"""Holt Boersenpreise und Wetter, sagt die naechsten Tage voraus und schreibt daten/preise.json.

Aufruf:  python werkzeuge/prognose.py                    neue Vorschau, Prognosen ins Archiv legen
         python werkzeuge/prognose.py --rueckblick 60    zusaetzlich 60 vergangene Tage nachrechnen
Braucht: pandas, numpy, scikit-learn
Quellen: smard.de, ersatzweise energy-charts.info (Bundesnetzagentur | SMARD.de, CC BY 4.0), Deutscher Wetterdienst ueber Bright Sky,
         fuer den Rueckblick alte Wettervorhersagen von Open-Meteo (CC BY 4.0)
"""
import datetime as dt, json, os, pathlib, sys, time, urllib.request
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
import numpy as np, pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor
from gebiete import GEBIETE

ZIEL = pathlib.Path(__file__).resolve().parent.parent / "daten" / "preise.json"
ARCHIV = ZIEL.with_name("archiv.json")
TZ = "Europe/Berlin"
VORLAUF, ARCHIV_TAGE = (1, 2, 3, 4, 5), 120     # aufgehoben wird die Prognose von 1 bis 5 Tagen vorher
MONATE_TRAINING, TAGE_VORSCHAU = 17, 6          # heute + 5 weitere Tage
ORTE = {"nord": (54.3, 9.1), "nordwest": (53.0, 8.0), "ost": (52.4, 12.5),
        "mitte": (51.0, 9.5), "west": (51.2, 6.8), "sued": (48.4, 11.0)}
RANG = {"n": 1, "v": 2, "e": 3}                 # eine bessere Quelle wird nie durch eine schlechtere ersetzt
SONNE = ["nord", "ost", "west", "sued"]          # Stationen mit lueckenlosen Strahlungsdaten
NACHBARN = {"nordwest": ["nord", "west"], "mitte": ["ost", "west", "sued"]}     # springen ein, wenn dort Strahlungsdaten fehlen
# Bestimmt am Rueckblick 25.10. bis 24.12.2026 mit den damaligen Wettervorhersagen: So liegen bei 1, 3 und 5 Tagen
# Vorlauf jeweils rund 80 % der Stunden in der Spanne.
SPANNE_BASIS, SPANNE_JE_TAG = 28.0, 7.0          # EUR/MWh


def hole(url, versuche=3):
    for i in range(versuche):
        try:
            with urllib.request.urlopen(url, timeout=20) as r:
                return json.load(r)
        except Exception:
            if i == versuche - 1:
                raise
            time.sleep(2 ** (i + 1))


def zeitbloecke(von, bis, tage=92):
    while von <= bis:
        ende = min(von + dt.timedelta(days=tage - 1), bis)
        yield von, ende
        von = ende + dt.timedelta(days=1)


def preise_energy_charts(von, bis):
    """Ersatzquelle mit denselben Preisen."""
    teile = []
    for a, b in zeitbloecke(von, bis):
        j = hole(f"https://api.energy-charts.info/price?bzn=DE-LU&start={a}&end={b}")
        teile.append(pd.Series(j["price"], index=pd.to_datetime(j["unix_seconds"], unit="s", utc=True), dtype=float))
    return pd.concat(teile)


def preise_smard(von, bis):
    """Originalquelle der Bundesnetzagentur, in Wochendateien."""
    basis = "https://www.smard.de/app/chart_data/4169/DE-LU/"
    a, b = (pd.Timestamp(x, tz=TZ).timestamp() * 1000 for x in (von, bis + dt.timedelta(days=1)))
    wochen = [t for t in hole(f"{basis}index_quarterhour.json")["timestamps"] if a - 8 * 86400_000 < t < b]
    with ThreadPoolExecutor(5) as pool:
        reihen = pool.map(lambda t: hole(f"{basis}4169_DE-LU_quarterhour_{t}.json")["series"], wochen)
    punkte = [(t, p) for r in reihen for t, p in r if p is not None and a <= t < b]
    return pd.Series([p for _, p in punkte], index=pd.to_datetime([t for t, _ in punkte], unit="ms", utc=True), dtype=float)


def lade_preise(von, bis):
    for quelle in (preise_smard, preise_energy_charts):
        try:
            s = quelle(von, bis).dropna().sort_index()
        except Exception as fehler:
            print(quelle.__name__, "nicht erreichbar:", fehler)
            continue
        s = s[~s.index.duplicated()]
        # Nur vollstaendige Tage: ein halb gelieferter letzter Tag gilt als noch unbekannt
        letzter = s.index[-1].tz_convert(TZ)
        if letzter + pd.Timedelta(minutes=15) < letzter.normalize() + pd.DateOffset(days=1):
            s = s[s.index < letzter.normalize()]
        return s
    raise SystemExit("Keine Preisquelle erreichbar, die Daten bleiben unveraendert")


def lade_wetter(von, bis):
    aufgaben = [(o, a, b) for o in ORTE for a, b in zeitbloecke(von, bis, 184)]
    def eins(x):
        o, a, b = x
        la, lo = ORTE[o]
        b = b + dt.timedelta(days=1)
        return o, hole(f"https://api.brightsky.dev/weather?lat={la}&lon={lo}&date={a}&last_date={b}")["weather"]
    with ThreadPoolExecutor(5) as pool:
        roh = list(pool.map(eins, aufgaben))
    je_ort = {}
    for o in ORTE:
        d = pd.DataFrame([z for n, t in roh if n == o for z in t])[["timestamp", "temperature", "wind_speed", "solar", "cloud_cover"]]
        d.index = pd.to_datetime(d.pop("timestamp"), utc=True)
        je_ort[o] = d[~d.index.duplicated()].sort_index().astype(float).interpolate(limit=6)
    return pd.concat(je_ort, axis=1)


def strahlung(wetter, stunden):
    """Einstrahlung je Region in kWh/m2 fuer die Stunde ab dem Zeitpunkt. Der Wetterdienst meldet sie immer fuer die Stunde davor."""
    danach = wetter.xs("solar", axis=1, level=1).reindex(stunden + pd.Timedelta(hours=1))
    return {o: [round(max(0.0, float(x)), 3) for x in danach[o].fillna(danach[NACHBARN.get(o, SONNE)].mean(axis=1)).ffill().fillna(0)] for o in ORTE}


def strahlung_gebiete(stunden, laden=None):
    """Einstrahlung in W/m2 je zweistelligem Postleitzahlgebiet, fuer die eigene Photovoltaik. o = Ort, w = Werte je Stunde ab dem Zeitpunkt.
    Fehlt ein Wert, gilt das Mittel der drei naechsten Gebiete mit Wert. Faellt der Abruf ganz aus, nimmt die App die sechs Regionen."""
    ende = time.time() + 120          # ist der Dienst langsam, reichen die bis dahin geladenen Gebiete
    def eins(g):
        la, lo = GEBIETE[g]
        if time.time() > ende:
            return g, None
        try:
            w = (laden or hole)(f"https://api.brightsky.dev/weather?lat={la}&lon={lo}&date={stunden[0]:%Y-%m-%dT%H:%MZ}"
                                f"&last_date={stunden[-1] + pd.Timedelta(hours=2):%Y-%m-%dT%H:%MZ}")["weather"]
            r = pd.Series([z["solar"] for z in w], index=pd.to_datetime([z["timestamp"] for z in w], utc=True), dtype=float)
            return g, r[~r.index.duplicated()].reindex(stunden + pd.Timedelta(hours=1))
        except Exception as f:
            print(f"Gebiet {g}: {f}", file=sys.stderr)
            return g, None
    with ThreadPoolExecutor(4) as pool:
        t = pd.DataFrame({g: r for g, r in pool.map(eins, GEBIETE) if r is not None})
    if t.shape[1] < len(GEBIETE) / 2 or t.isna().mean().mean() > 0.3:
        return {}
    aus = {}
    for g, (la, lo) in GEBIETE.items():
        nah = sorted((x for x in t if x != g), key=lambda x: (GEBIETE[x][0] - la) ** 2 + ((GEBIETE[x][1] - lo) * 0.63) ** 2)
        w = t[g].copy() if g in t else pd.Series(np.nan, index=t.index)
        for i in w.index[w.isna()]:
            w[i] = np.mean([t.at[i, x] for x in nah if not np.isnan(t.at[i, x])][:3] or [0])
        aus[g] = {"o": [la, lo], "w": [round(max(0.0, x) * 1000) for x in w]}
    return aus


def lade_vorhersagefehler(tage_zurueck):
    """Wie weit lagen die Wettervorhersagen damals daneben? Je Vorlauf 1 bis 6 Tage: Vorhersage von damals minus letzter Stand."""
    namen = {"temperature": "temperature_2m", "wind_speed": "wind_speed_10m", "solar": "shortwave_radiation", "cloud_cover": "cloud_cover"}
    felder = [n + z for n in namen.values() for z in [""] + [f"_previous_day{k}" for k in range(1, max(VORLAUF) + 2)]]
    la, lo = (",".join(str(ORTE[o][i]) for o in ORTE) for i in (0, 1))
    antwort = hole(f"https://previous-runs-api.open-meteo.com/v1/forecast?latitude={la}&longitude={lo}&hourly={','.join(felder)}"
                   f"&past_days={tage_zurueck}&forecast_days=1&timezone=UTC")
    je_ort = {o: pd.DataFrame(a["hourly"]).set_index("time").astype(float) for o, a in zip(ORTE, antwort)}
    fehler = {}
    for k in range(1, max(VORLAUF) + 2):
        spalten = {}
        for o, d in je_ort.items():
            for name, n in namen.items():
                spalten[(o, name)] = (d[f"{n}_previous_day{k}"] - d[n]) / (1000 if name == "solar" else 1)   # W/m2 -> kWh/m2
        f = pd.DataFrame(spalten)
        f.index = pd.to_datetime(f.index, utc=True)
        fehler[k] = f
    return fehler


def wetter_von_damals(wetter, fehler, ursprung):
    """Ersetzt das gemessene Wetter nach 'ursprung' durch das, was mittags am Tag 'ursprung' vorhergesagt war."""
    w = wetter.copy()
    for k in range(1, max(VORLAUF) + 1):
        a, b = tag_grenzen(ursprung + dt.timedelta(days=k))
        if b > fehler[k].index[-1] + pd.Timedelta(hours=1):
            break                                 # Tage in der Zukunft werden nicht verglichen
        st = w.index[(w.index >= a) & (w.index < b)]
        frueh = st.tz_convert(TZ).hour < 12       # fuer den Nachmittag gab es mittags nur die einen Tag aeltere Vorhersage
        f = fehler[k].reindex(st).where(pd.Series(frueh, index=st), fehler[k + 1].reindex(st), axis=0)[w.columns]
        if f.isna().any(axis=None):
            return None
        neu = w.loc[st] + f
        for name, oben in (("wind_speed", None), ("solar", None), ("cloud_cover", 100)):
            sp = [c for c in w.columns if c[1] == name]
            neu[sp] = neu[sp].clip(0, oben)
        w.loc[st] = neu
    return w


def ostern(j):
    a, b, c = j % 19, j // 100, j % 100
    d, e, f = b // 4, b % 4, (b + 8) // 25
    g = (b - f + 1) // 3
    h = (19 * a + b - d - g + 15) % 30
    i, k = c // 4, c % 4
    l = (32 + 2 * e + 2 * i - h - k) % 7
    m = (a + 11 * h + 22 * l) // 451
    n = h + l - 7 * m + 114
    return dt.date(j, n // 31, n % 31 + 1)


def feiertag(d):
    e = ostern(d.year)
    return (d.month, d.day) in {(1, 1), (5, 1), (10, 3), (12, 25), (12, 26)} or (d - e).days in (-2, 1, 39, 50)


def merkmale(idx, wetter, niveau):
    w = wetter.reindex(idx)
    v = w.xs("wind_speed", axis=1, level=1)
    X = pd.DataFrame({f"w_{o}": v[o] for o in ORTE}, index=idx)
    X["wind"] = v.mean(axis=1)
    X["wind3"] = (np.clip(v, 0, 45) ** 3).mean(axis=1) / 1e3
    X["wind_roll"] = X["wind"].rolling(5, center=True, min_periods=1).mean()
    X["sol"] = w[[(o, "solar") for o in SONNE]].mean(axis=1)
    X["cloud"] = w.xs("cloud_cover", axis=1, level=1).mean(axis=1)
    X["temp"] = w.xs("temperature", axis=1, level=1).mean(axis=1)
    lokal = idx.tz_convert(TZ)
    X["h"], X["dow"], X["doy"] = lokal.hour, lokal.dayofweek, lokal.dayofyear
    frei = {d: feiertag(d) for d in set(lokal.date)}
    X["frei"] = [2 if frei[d] or d.weekday() == 6 else 1 if d.weekday() == 5 else 0 for d in lokal.date]
    X["xmas"] = [int((d.month == 12 and d.day >= 22) or (d.month == 1 and d.day <= 2)) for d in lokal]
    X["lev"] = niveau
    return X


def trainiere(X, y, quantil=None):
    alter = (X.index[-1] - X.index).days.values
    m = HistGradientBoostingRegressor(loss="squared_error" if quantil is None else "quantile", quantile=quantil,
                                      max_iter=220, learning_rate=.05, max_leaf_nodes=24, min_samples_leaf=30,
                                      l2_regularization=2, random_state=1)
    return m.fit(X, y, sample_weight=np.exp(-alter / 240))


def lerndaten(stunde, wetter):
    niveau = stunde.rolling(24 * 14, min_periods=24 * 7).mean().shift(48)
    lern = stunde.index[24 * 14:]
    X = merkmale(lern, wetter, niveau.reindex(lern))
    y = stunde.reindex(lern) - X["lev"]
    ok = y.notna()
    return X[ok], y[ok]


def sage_voraus(X, y, stunde, wetter, st, ab):
    """Mittlere Prognose und Spanne in EUR/MWh fuer die Stunden st; ab = erste Zeit ohne Boersenpreis."""
    stand = stunde.iloc[-24 * 14:].mean()
    Z = merkmale(st, wetter, stand)
    mitte = trainiere(X, y).predict(Z) + stand
    tief, hoch = (trainiere(X, y, q).predict(Z) + stand for q in (.1, .9))
    extra = SPANNE_BASIS + SPANNE_JE_TAG * np.clip((st - ab).total_seconds() / 86400, 0, None)
    return pd.DataFrame({"m": mitte, "l": np.minimum(tief, mitte) - extra, "h": np.maximum(hoch, mitte) + extra}, index=st)


def nach_stunde(s):
    """24 Werte in ct/kWh nach Ortszeit; bei der Zeitumstellung wird die doppelte Stunde gemittelt."""
    g = (s / 10).groupby(s.index.tz_convert(TZ).hour).mean()
    return [round(float(g[h]), 1) if h in g.index and pd.notna(g[h]) else None for h in range(24)]


def tag_grenzen(tag):
    a = pd.Timestamp(tag, tz=TZ)
    return a.tz_convert("UTC"), (a + pd.DateOffset(days=1)).tz_convert("UTC")


def rueckrechnung(aufgabe):
    """Stellt sich auf den Tag 'ursprung' und nutzt nur Preise und Wettervorhersagen, die damals bekannt waren.
    Fehlen die alten Vorhersagen, rechnet es mit gemessenem Wetter und markiert das mit "n"."""
    ursprung, stunde, wetter, X, y, fehler = aufgabe
    damals = wetter_von_damals(wetter, fehler, ursprung) if fehler else None
    art = "n" if damals is None else "v"
    wetter = wetter if damals is None else damals
    ab = tag_grenzen(ursprung)[1]
    bekannt, vor = stunde[stunde.index < ab], X.index < ab
    st = pd.date_range(ab, tag_grenzen(ursprung + dt.timedelta(days=max(VORLAUF)))[1], freq="1h", inclusive="left")
    P = sage_voraus(X[vor], y[vor], bekannt, wetter, st, ab)
    aus = []
    for k in VORLAUF:
        a, b = tag_grenzen(ursprung + dt.timedelta(days=k))
        t = P[(P.index >= a) & (P.index < b)]
        aus.append((str(ursprung + dt.timedelta(days=k)), str(k), {"p": nach_stunde(t.m), "l": nach_stunde(t.l), "h": nach_stunde(t.h), "a": art}))
    return aus


def pflege_archiv(stunde, wetter, X, y, vorschau, prognose_ab, heute, rueckblick):
    """Archiv je Tag: ist = echter Preis, v = Prognosen je Vorlauf; a = "e" echt ausgegeben,
    "v" nachgerechnet mit damaliger Wettervorhersage, "n" nachgerechnet mit gemessenem Wetter."""
    archiv = json.loads(ARCHIV.read_text()) if ARCHIV.exists() else {"tage": {}}
    tage = archiv["tage"]
    # Echte Prognosen dieses Laufs. Die erste des Tages zaehlt, spaetere ueberschreiben sie nicht.
    for k in VORLAUF:
        a, b = tag_grenzen(heute.date() + dt.timedelta(days=k))
        t = vorschau[(vorschau.index >= a) & (vorschau.index < b)]
        if a < prognose_ab or t.empty:
            continue
        v = tage.setdefault(str(heute.date() + dt.timedelta(days=k)), {"v": {}})["v"]
        if v.get(str(k), {}).get("a") != "e":
            v[str(k)] = {"p": nach_stunde(t.m), "l": nach_stunde(t.l), "h": nach_stunde(t.h), "a": "e"}
    if rueckblick:
        letzter = (prognose_ab - pd.Timedelta(hours=1)).tz_convert(TZ).date()
        ziele = {str(letzter - dt.timedelta(days=n)) for n in range(rueckblick)}
        ursprung = [letzter - dt.timedelta(days=n) for n in range(1, rueckblick + max(VORLAUF))]
        try:
            fehler = lade_vorhersagefehler(min(92, rueckblick + 2 * max(VORLAUF) + 1))
        except Exception as x:
            fehler = None
            print("Alte Wettervorhersagen nicht erreichbar, nachgerechnet wird mit gemessenem Wetter:", x)
        with ProcessPoolExecutor(os.cpu_count()) as pool:
            for liste in pool.map(rueckrechnung, [(u, stunde, wetter, X, y, fehler) for u in ursprung]):
                for tag, k, eintrag in liste:
                    if tag in ziele:
                        v = tage.setdefault(tag, {"v": {}})["v"]
                        if RANG[eintrag["a"]] >= RANG.get(v.get(k, {}).get("a"), 0) and v.get(k, {}).get("a") != "e":
                            v[k] = eintrag
    for tag, z in tage.items():
        a, b = tag_grenzen(tag)
        if b <= prognose_ab:
            neu, alt = nach_stunde(stunde[(stunde.index >= a) & (stunde.index < b)]), z.get("ist") or [None] * 24
            ist = [n if n is not None else v for n, v in zip(neu, alt)]   # eine Luecke der Quelle loescht keinen bekannten Preis
            if any(x is not None for x in ist):
                z["ist"] = ist
    archiv["tage"] = dict(sorted(tage.items())[-ARCHIV_TAGE - max(VORLAUF):])
    ARCHIV.write_text(json.dumps(archiv, separators=(",", ":")))
    print("Archiv:", len(archiv["tage"]), "Tage,", ARCHIV.stat().st_size // 1024, "KB")


def main():
    jetzt = pd.Timestamp.now(tz=TZ)
    heute = jetzt.normalize()
    ende = heute + pd.DateOffset(days=TAGE_VORSCHAU)
    von = (heute - pd.DateOffset(months=MONATE_TRAINING)).date()
    t0 = time.time()
    with ThreadPoolExecutor(2) as pool:
        p, w = pool.submit(lade_preise, von, (heute + pd.DateOffset(days=1)).date()), pool.submit(lade_wetter, von, ende.date())
        preise, wetter = p.result(), w.result()
    print(f"geladen in {time.time() - t0:.0f} s")

    stunde = preise.resample("1h").mean().dropna()
    X, y = lerndaten(stunde, wetter)

    raster = pd.date_range(heute.tz_convert("UTC"), ende.tz_convert("UTC"), freq="15min", inclusive="left")
    ab = preise.index[-1] + pd.Timedelta(minutes=15)
    st = pd.date_range(raster[0], raster[-1], freq="1h")
    V = sage_voraus(X, y, stunde, wetter, st, ab)
    P = V.reindex(raster, method="ffill")
    bekannt = preise.reindex(raster)
    P = P.where(bekannt.isna(), pd.DataFrame({k: bekannt for k in "mlh"}))
    if P.isna().any().any():
        raise SystemExit("Luecken in den Preisen, daten/preise.json bleibt unveraendert")

    r = lambda s: [round(float(x) / 10, 2) for x in s]          # EUR/MWh -> ct/kWh
    wst = wetter.reindex(st).ffill()
    ZIEL.write_text(json.dumps({
        "stand": int(jetzt.timestamp()), "start": int(raster[0].timestamp()), "schritt": 900,
        "prognoseAb": int(min(ab, raster[-1] + pd.Timedelta(minutes=15)).timestamp()),
        "boerse": r(P.m), "tief": r(P.l), "hoch": r(P.h),
        "temp": {o: [round(float(x), 1) for x in wst[(o, "temperature")]] for o in ORTE},
        "wind": [round(float(x), 1) for x in wst.xs("wind_speed", axis=1, level=1).mean(axis=1)],
        "sonne": [round(float(x), 3) for x in wst[[(o, "solar") for o in SONNE]].mean(axis=1)],
        "strahlung": strahlung(wetter, st), "gebiete": strahlung_gebiete(st),
    }, separators=(",", ":")))
    print("bekannt bis", ab.tz_convert(TZ), "| Vorschau bis", ende, "| Trainingsstunden", len(X))
    t = P.m.groupby(raster.tz_convert(TZ).date).agg(["min", "mean", "max"]) / 10
    print(t.round(1))
    rueckblick = int(sys.argv[sys.argv.index("--rueckblick") + 1]) if "--rueckblick" in sys.argv else 0
    pflege_archiv(stunde, wetter, X, y, V, ab, heute, rueckblick)
    print(f"fertig nach {time.time() - t0:.0f} s")


if __name__ == "__main__":
    main()
