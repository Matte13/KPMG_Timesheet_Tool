import argparse
import calendar
import getpass
import hashlib
import json
import os
import re
import secrets
import sqlite3
import time
from datetime import date, timedelta
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path
from uuid import uuid4

from flask import Flask, abort, jsonify, request, send_from_directory, session
from werkzeug.security import check_password_hash, generate_password_hash

VERSION = "1.3.1"
ROOT = Path(__file__).parent
DB = Path(os.getenv("ALLOCATE_DB", str(ROOT / "data" / "allocate.sqlite")))
app = Flask(__name__)
app.secret_key = os.getenv("SESSION_SECRET") or secrets.token_hex(32)
app.config.update(SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE="Lax",
                  SESSION_COOKIE_SECURE=os.getenv("ALLOCATE_HTTPS", "1") == "1",
                  PERMANENT_SESSION_LIFETIME=timedelta(hours=8), MAX_CONTENT_LENGTH=128 * 1024)

INVALID_HASH = generate_password_hash(secrets.token_hex(24))

ACTIVITIES = ["Ferie", "Permessi", "Malattia / Assenze", "Scarico", "Formazione", "Sviluppo", "Altri manager"]
LOCKED_ACTIVITIES = 3



def period_for(day):
    return f"{day:%Y-%m}-{'1' if day.day <= 15 else '2'}"


def bounds(period):
    if not re.fullmatch(r'20\d{2}-(0[1-9]|1[0-2])-[12]', period or ""):
        abort(400, "Quindicina non valida.")
    year, month, half = map(int, period.split("-"))
    return date(year, month, 1 if half == 1 else 16), date(
        year, month, 15 if half == 1 else calendar.monthrange(year, month)[1])


def open_db():
    DB.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(DB, timeout=15)
    db.executescript("""
        CREATE TABLE IF NOT EXISTS records (id TEXT PRIMARY KEY, payload TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS accounts (
            username TEXT PRIMARY KEY, password_hash TEXT NOT NULL,
            oid TEXT UNIQUE NOT NULL, role TEXT NOT NULL, name TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS login_attempts (
            bucket TEXT PRIMARY KEY, count INTEGER NOT NULL, expires INTEGER NOT NULL
        );
    """)
    return db


def get(db, key, default=None):
    row = db.execute("SELECT payload FROM records WHERE id=?", (key,)).fetchone()
    return json.loads(row[0]) if row else default


def put(db, key, payload):
    db.execute("INSERT INTO records VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload",
               (key, json.dumps(payload)))


def annual(db, year):
    return get(db, f"calendar:{year}", {"dates": [], "configured": False})


def fiscal_year(day):
    return day.year + (day.month >= 10)


def expected(person, start, end, holidays):
    return round(sum(person["daily"] for delta in range((end-start).days+1)
                     if (d := start+timedelta(days=delta)).weekday() < 5
                     and d.isoformat() not in holidays), 2)


def initial():
    return dict(rev=0, records={}, drafts={}, targets={}, closed={})


def actor():
    identity = session.get("identity")
    if not identity:
        abort(401, "Accedi con il tuo account KPMG Timesheet Tool.")
    db = open_db()
    try:
        account = db.execute("SELECT password_hash,role,name FROM accounts WHERE oid=?",
                             (identity["oid"],)).fetchone()
    finally:
        db.close()
    if not account or not secrets.compare_digest(
        identity.get("credential", ""), hashlib.sha256(account[0].encode()).hexdigest()
    ):
        session.clear()
        abort(401, "Accedi con il tuo account KPMG Timesheet Tool.")
    return identity["oid"], account[1], account[2]


def scope(config, oid, role, historical=()):
    people = [p for p in config["people"] if (oid == p["oid"] and not p.get("archived") if role == "resource"
              else True)]
    ids = {p["id"] for p in people}
    projects = [p for p in config["projects"] if ids.intersection(p["resources"]) or p["id"] in historical]
    if role == "resource":
        projects = [{k: p[k] for k in ("id", "client", "name", "code", "user_code", "resources", "closed", "archived")
                     if k in p} for p in projects]
        for p in projects:
            p["resources"] = list(ids.intersection(p["resources"]))
    return people, projects


def number(value, max_value):
    if type(value) not in (int, float) or not 0 <= value <= max_value:
        abort(400, "Valore numerico fuori intervallo.")
    return round(value, 2)


def form(value, allowed, historic=()):
    if not isinstance(value, dict):
        abort(400, "Scheda ore non valida.")
    projects = value.get("projects")
    activities = value.get("activities")
    note = value.get("note", "")
    if (not isinstance(projects, dict) or set(projects)-({p["id"] for p in allowed if not p["closed"]} | set(historic))
            or not isinstance(activities, list) or len(activities) not in (len(ACTIVITIES)-1, len(ACTIVITIES))
            or not isinstance(note, str) or len(note) > 500):
        abort(400, "Progetti, attività o nota non validi.")
    return dict(projects={k: number(v, 240) for k,v in projects.items()},
                activities=[number(v,240) for v in activities] + [0]*(len(ACTIVITIES)-len(activities)), note=note)


def total(item):
    return round(sum(item["projects"].values())+sum(item["activities"]), 2)


def cost(hours, rate, realization, secretarial):
    h, r, f, s = map(lambda x: Decimal(str(x)), (hours, rate, realization, secretarial))
    return float((h*(r*f+s)).quantize(Decimal(".01"), rounding=ROUND_HALF_UP))


def project_usage(saved_periods, period, ids, visible):
    hours = dict.fromkeys(ids, 0)
    prior = dict.fromkeys(ids, 0)
    confirmed = dict.fromkeys(ids, 0)
    for key, state in saved_periods.items():
        for person, record in state["records"].items():
            if person not in visible:
                continue
            for pid, h in record.get("validated", {}).get("projects", {}).items():
                if pid in hours:
                    hours[pid] += h
        for snapshot in state["closed"].values():
            for pid, spend in snapshot["costs"].items():
                if pid in confirmed:
                    confirmed[pid] += spend
                    if key < period:
                        prior[pid] += spend
    return hours, prior, confirmed


@app.get("/")
def home():
    return send_from_directory(ROOT / "static", "index.html")


@app.errorhandler(400)
@app.errorhandler(401)
@app.errorhandler(403)
@app.errorhandler(409)
@app.errorhandler(429)
@app.errorhandler(503)
def error(exc):
    if request.path.startswith("/api/"):
        return jsonify(error=exc.description, version=VERSION), exc.code
    return exc


def csrf():
    token = session.get("csrf")
    if not token or not secrets.compare_digest(request.headers.get("X-CSRF-Token",""), token):
        abort(403, "Sessione scaduta. Ricarica la pagina.")


@app.get("/api/session")
def session_info():
    return jsonify(csrf=session.setdefault("csrf", secrets.token_hex(32)))


def limit_attempts(db, key):
    now = int(time.time())
    db.execute("DELETE FROM login_attempts WHERE expires <= ?", (now,))
    bucket = hashlib.sha256(key.encode()).hexdigest()
    attempt = db.execute("SELECT count FROM login_attempts WHERE bucket=?", (bucket,)).fetchone()
    if attempt and attempt[0] >= 15:
        db.commit()
        abort(429, "Troppi tentativi. Riprova fra 15 minuti.")
    db.execute("""INSERT INTO login_attempts VALUES (?, 1, ?)
                  ON CONFLICT(bucket) DO UPDATE SET count=count+1""", (bucket,now+900))


@app.post("/api/login")
def login():
    csrf()
    body = request.get_json()
    username, password = body.get("username"), body.get("password")
    if not isinstance(username, str) or not isinstance(password, str) or len(password) > 256:
        abort(400, "Credenziali non valide.")
    username = username.strip().lower()
    if not re.fullmatch(r"[a-z0-9._@+-]{1,120}", username):
        abort(401, "Nome utente o password non validi.")
    db = open_db()
    try:
        db.execute("BEGIN IMMEDIATE")
        limit_attempts(db, f"login:{request.remote_addr}:{username}")
        account = db.execute(
            "SELECT password_hash,oid,role,name FROM accounts WHERE username=?", (username,)
        ).fetchone()
        db.commit()
    finally:
        db.close()
    if not check_password_hash(account[0] if account else INVALID_HASH, password) or not account:
        abort(401, "Nome utente o password non validi.")
    session.clear()
    session.permanent = True
    session["identity"] = {"oid": account[1], "credential": hashlib.sha256(account[0].encode()).hexdigest()}
    return jsonify(ok=True)


@app.route("/api/profile", methods=["GET", "POST"])
def profile():
    oid, role, _ = actor()
    db = open_db()
    try:
        if request.method == "POST":
            csrf()
            db.execute("BEGIN IMMEDIATE")
        row = db.execute("SELECT username, password_hash FROM accounts WHERE oid=?", (oid,)).fetchone()
        if not row or not secrets.compare_digest(
            session["identity"]["credential"], hashlib.sha256(row[1].encode()).hexdigest()
        ):
            abort(401, "Sessione scaduta. Accedi di nuovo.")
        username, password_hash = row
        if request.method == "GET":
            return jsonify(username=username)

        body = request.get_json()
        if not isinstance(body, dict):
            abort(400, "Credenziali non valide.")
        new_username = body.get("username")
        current_password = body.get("current_password")
        new_password = body.get("new_password", "")
        if not isinstance(new_username, str):
            abort(400, "Nome utente non valido.")
        new_username = new_username.strip().lower()
        if not re.fullmatch(r"[a-z0-9._@+-]{1,120}", new_username):
            abort(400, "Nome utente non valido.")
        if not isinstance(current_password, str) or not 1 <= len(current_password) <= 256:
            abort(400, "Inserisci la password attuale.")
        if not isinstance(new_password, str) or (new_password and not 12 <= len(new_password) <= 256):
            abort(400, "La nuova password deve avere fra 12 e 256 caratteri.")

        limit_attempts(db, f"profile:{oid}")
        if not check_password_hash(password_hash, current_password):
            db.commit()
            abort(400, "La password attuale non è corretta.")
        if db.execute("SELECT 1 FROM accounts WHERE username=? AND oid<>?", (new_username,oid)).fetchone():
            abort(409, "Nome utente già in uso.")
        if new_password:
            password_hash = generate_password_hash(new_password)
        db.execute("UPDATE accounts SET username=?, password_hash=? WHERE oid=?",
                   (new_username,password_hash,oid))
        if role == "resource" and new_username != username:
            config = get(db,"catalogue",{"people":[],"projects":[]})
            resource = next((p for p in config["people"] if p["oid"] == oid), None)
            if resource:
                resource.setdefault("import_username", username)
                resource["username"] = new_username
                config["rev"] = config.get("rev",0)+1
                put(db,"catalogue",config)
        db.commit()
        session["identity"] = {"oid":oid,"credential":hashlib.sha256(password_hash.encode()).hexdigest()}
        return jsonify(username=new_username)
    finally:
        db.close()


@app.post("/api/logout")
def logout():
    csrf()
    session.clear()
    return jsonify(ok=True)


@app.route("/api/catalogue", methods=["GET", "POST"])
def catalogue_api():
    _, role, _ = actor()
    if role != "manager":
        abort(403, "Operazione riservata all’amministratore.")
    db = open_db()
    try:
        if request.method == "POST":
            csrf()
            db.execute("BEGIN IMMEDIATE")
        config = get(db,"catalogue",{"people": [], "projects": []})
        if request.method == "POST":
            body = request.json
            kind = body.get("kind")
            if kind not in ("people","projects"):
                abort(400,"Anagrafica non valida.")
            key = body.get("id")
            existing = next((row for row in config[kind] if row["id"] == key), None)
            if key and (not existing or existing.get("archived")):
                abort(400,"Voce inesistente.")
            if body.get("rev") != config.get("rev",0):
                abort(409,"Anagrafica aggiornata. Ricarica la pagina.")
            key = key or uuid4().hex
            def label(field):
                value = body.get(field)
                if not isinstance(value,str) or not value.strip() or len(value.strip()) > 160:
                    abort(400,"Compila tutti i campi di testo.")
                return value.strip()
            def optional_label(field, limit):
                value = body.get(field, (existing or {}).get(field, ""))
                if not isinstance(value, str) or len(value.strip()) > limit:
                    abort(400, "Campo di testo non valido.")
                return value.strip()

            if kind == "people":
                row = dict(id=key,name=label("name"),rate=number(body.get("rate"),10000),
                           daily=number(body.get("daily"),24),
                           seniority=optional_label("seniority",80),
                           target=existing["target"] if existing else number(body.get("target",50),100),
                           oid=existing["oid"] if existing else key)
                username = label("username").lower()
                if not re.fullmatch(r"[a-z0-9._@+-]{1,120}", username):
                    abort(400, "Nome utente non valido.")
                password = body.get("password") or ""
                if not isinstance(password, str) or (password and not 12 <= len(password) <= 256):
                    abort(400, "La password deve avere fra 12 e 256 caratteri.")
                credentials = db.execute(
                    "SELECT password_hash FROM accounts WHERE oid=?", (row["oid"],)
                ).fetchone()
                if not password and not credentials:
                    abort(400, "Imposta una password iniziale.")
                if db.execute("SELECT 1 FROM accounts WHERE username=? AND oid<>?",
                              (username, row["oid"])).fetchone():
                    abort(409, "Nome utente già in uso.")
                password_hash = generate_password_hash(password) if password else credentials[0]
                db.execute("""INSERT INTO accounts VALUES (?,?,?,?,?)
                              ON CONFLICT(oid) DO UPDATE SET username=excluded.username,
                              password_hash=excluded.password_hash,name=excluded.name""",
                           (username, password_hash,row["oid"],"resource",row["name"]))
                row["username"] = username
                manager_oid = body.get("manager_oid", (existing or {}).get("manager_oid",""))
                if not isinstance(manager_oid, str) or (manager_oid and not db.execute(
                    "SELECT 1 FROM accounts WHERE oid=? AND role='manager'", (manager_oid,)
                ).fetchone()):
                    abort(400, "Seleziona un account amministratore valido.")
                if manager_oid and any(p["id"] != key and p.get("manager_oid") == manager_oid
                                       for p in config["people"]):
                    abort(409, "L’amministratore è già collegato a un’altra risorsa.")
                row["manager_oid"] = manager_oid
            else:
                assigned = body.get("resources")
                if not isinstance(assigned,list) or any(i not in {p["id"] for p in config["people"] if not p.get("archived")} for i in assigned):
                    abort(400,"Assegnazioni non valide.")
                code = label("code")
                if any(p["id"] != key and p["code"].casefold() == code.casefold() for p in config["projects"]):
                    abort(400,"Codice contratto già utilizzato.")
                row = dict(id=key,client=label("client"),name=label("name"),code=code,
                           user_code=label("user_code"),description=optional_label("description",1000),value=number(body.get("value"),1e10),
                           prior=number(body.get("prior"),1e10),
                           realization=number(body.get("realization"),100)/100,
                           closed=body.get("closed") is True,resources=sorted(set(assigned)))
            if existing:
                existing.update(row)
            else:
                config[kind].append(row)
            config["rev"] = config.get("rev",0)+1
            put(db,"catalogue",config)
            db.commit()
        managers = [dict(oid=oid,name=name,username=username) for oid,name,username in db.execute(
            "SELECT oid,name,username FROM accounts WHERE role='manager' ORDER BY name"
        )]
        return jsonify(**config, manager_accounts=managers)
    finally:
        db.close()


@app.post("/api/catalogue/lifecycle")
def catalogue_lifecycle():
    _, role, _ = actor()
    if role != "manager":
        abort(403, "Operazione riservata all’amministratore.")
    csrf()
    body = request.get_json()
    if not isinstance(body, dict):
        abort(400, "Richiesta non valida.")
    kind, action = body.get("kind"), body.get("action")
    if kind not in ("people","projects") or not (
        action == "delete" or (action == "conclude" and kind == "projects")
    ):
        abort(400, "Operazione non valida.")
    db = open_db()
    try:
        db.execute("BEGIN IMMEDIATE")
        config = get(db,"catalogue",{"people":[],"projects":[]})
        if body.get("rev") != config.get("rev",0):
            abort(409, "Anagrafica aggiornata. Ricarica la pagina.")
        item = next((row for row in config[kind] if row["id"] == body.get("id")), None)
        if item is None or item.get("archived"):
            abort(400, "Voce inesistente.")
        if kind == "projects":
            item["closed"] = True
        if action == "delete":
            item["archived"] = True
            if kind == "people":
                db.execute("DELETE FROM accounts WHERE oid=? AND role='resource'", (item["oid"],))
                for project in config["projects"]:
                    project["resources"] = [pid for pid in project["resources"] if pid != item["id"]]
        config["rev"] = config.get("rev",0)+1
        put(db,"catalogue",config)
        db.commit()
        return jsonify(ok=True)
    finally:
        db.close()


@app.route("/api/period", methods=["GET","POST"])
def period_api():
    oid, role, name = actor()
    today = date.today()
    period = request.args.get("p") or period_for(today)
    start, end = bounds(period)
    db = open_db()
    try:
        if request.method == "POST":
            csrf()
            db.execute("BEGIN IMMEDIATE")
        config = get(db, "catalogue", {"people": [], "projects": []})
        people, _ = scope(config, oid, role)
        visible = {p["id"]: p for p in people}
        past = end < today
        own = next((p["id"] for p in people if not p.get("archived") and p.get("manager_oid") == oid), None) if role == "manager" else None
        state = get(db, f"period:{period}") or initial()
        history = set()
        saved_periods = {key[7:]:json.loads(payload) for key,payload in db.execute(
            "SELECT id,payload FROM records WHERE id LIKE 'period:%'")}
        saved_periods[period] = state
        for saved in saved_periods.values():
            for pid in visible:
                record = saved["records"].get(pid, {})
                for key in ("submitted", "validated"):
                    history.update(record.get(key, {}).get("projects", {}))
        _, projects = scope(config, oid, role, history)
        project_ids = {p["id"] for p in projects}
        cal = annual(db, start.year)
        fy = fiscal_year(start)
        fee = get(db, f"fiscal-fee:{fy}", get(db, f"fee:{fy}", get(db, f"fee:{start.year}")))
        def hours(person):
            return state["closed"].get(person["id"], {}).get(
                "expected", expected(person, start, end, cal["dates"]))
        if request.method == "POST":
            body = request.json
            action = body.get("action")
            if body.get("rev") != state["rev"]:
                abort(409, "La quindicina è stata aggiornata. Ricarica prima di salvare.")
            if action in ("save", "submit") and role == "resource" and len(people) == 1:
                pid = people[0]["id"]
                record = state["records"].setdefault(pid, {})
                if past or "validated" in record or people[0].get("manager_oid"):
                    abort(409, "Questa scheda è in sola lettura.")
                if "submitted" in record:
                    abort(409, "Le ore sono già state inviate.")
                item = form(body.get("item"), [p for p in projects if pid in p["resources"]])
                if action == "submit" and total(item) != hours(people[0]):
                    abort(400, "Lo scostamento rispetto alle ore attese deve essere pari a 0.")
                record["submitted" if action == "submit" else "draft"] = item
            elif action in ("simulate", "validate") and role == "manager":
                entries = body.get("entries", {})
                if not isinstance(entries, dict) or not entries or set(entries)-set(visible):
                    abort(400, "Seleziona le risorse con ore inviate.")
                if action == "validate" and (not cal["configured"] or fee is None):
                    abort(400, "Configura festività e costo di segreteria prima della convalida.")
                for pid, value in entries.items():
                    record = state["records"].get(pid, {})
                    submitted = record.get("submitted")
                    direct = pid == own and not past and submitted is None
                    if (submitted is None and not direct) or pid in state["closed"]:
                        abort(409, "Puoi revisionare le ore inviate e inserire le tue ore nella quindicina in corso.")
                    source = submitted or {"projects":{},"note":""}
                    allowed = [p for p in config["projects"]
                               if pid in p["resources"] or p["id"] in source["projects"]]
                    if not isinstance(value, dict):
                        abort(400, "Scheda ore non valida.")
                    item = form({**value, "note":source["note"]}, allowed,source["projects"])
                    if submitted and item["activities"][:LOCKED_ACTIVITIES] != submitted["activities"][:LOCKED_ACTIVITIES]:
                        abort(400, "Ferie, permessi e malattia non sono modificabili nel simulatore.")
                    if action == "simulate":
                        state["drafts"][pid] = item
                        continue
                    if total(item) != hours(visible[pid]):
                        abort(400, f"Ore non in quadratura per {visible[pid]['name']}.")
                    state["records"].setdefault(pid,{})["validated"] = item
                    state["drafts"].pop(pid, None)
                    owned_costs = {p["id"]: cost(item["projects"][p["id"]],visible[pid]["rate"],
                                                 p["realization"],fee)
                                   for p in allowed if item["projects"].get(p["id"],0)}
                    secretarial = {project_id: cost(item["projects"][project_id],0,0,fee)
                                   for project_id in owned_costs}
                    state["closed"][pid] = dict(expected=hours(visible[pid]),
                        target=state["targets"].get(pid,visible[pid]["target"]), costs=owned_costs,
                        secretarial=secretarial)
            elif action == "target" and role == "manager":
                pid = body.get("id")
                if past or pid not in visible or pid in state["closed"] or visible[pid].get("archived"):
                    abort(400, "La risorsa o la quindicina non è modificabile.")
                state["targets"][pid] = number(body.get("target"),100)
            elif action == "calendar" and role == "manager":
                dates = body.get("dates")
                if not isinstance(dates,list) or len(dates)>366:
                    abort(400,"Elenco festività non valido.")
                try:
                    if any(date.fromisoformat(d).year != start.year for d in dates):
                        raise ValueError()
                except (TypeError, ValueError):
                    abort(400,"Le date devono appartenere all’anno selezionato.")
                fee = number(body.get("fee"),10000)
                put(db,f"calendar:{start.year}",dict(dates=sorted(set(dates)),configured=True))
                put(db,f"fiscal-fee:{fy}",fee)
                cal = annual(db,start.year)
            else:
                abort(403, "Operazione non consentita.")
            state["rev"] += 1
            put(db,f"period:{period}",state)
            db.commit()
        usage, prior, confirmed = project_usage(saved_periods,period,project_ids,visible)
        for p in projects:
            p["hours"] = usage[p["id"]]
            if role == "manager":
                opening_balance = p.get("prior",0)
                p["budget_used"] = round(opening_balance + confirmed[p["id"]],2)
                p["prior"] = round(opening_balance + prior[p["id"]],2)
                snapshots = state["closed"].values()
                p["period_cost"] = sum(snapshot["costs"].get(p["id"],0) for snapshot in snapshots)
                p["period_secretarial"] = sum(snapshot.get("secretarial",{}).get(p["id"],0)
                                             for snapshot in snapshots)
                p["legacy_secretarial"] = any(
                    p["id"] in snapshot["costs"] and "secretarial" not in snapshot for snapshot in snapshots
                )
        output = []
        for p in people:
            pid = p["id"]
            record = state["records"].get(pid,{})
            if p.get("archived") and not (record.get("submitted") or record.get("validated")):
                continue
            display = {k:p[k] for k in ("id","name")}
            if role == "manager":
                display.update(rate=p["rate"], direct=bool(p.get("manager_oid")),
                               archived=bool(p.get("archived")), self_entry=pid == own and not past)
            output.append(dict(**display, expected=hours(p),
                target=state["closed"].get(pid,{}).get("target", state["targets"].get(pid,p["target"])),
                record=state["records"].get(pid,{}),
                simulation=state["drafts"].get(pid) if role == "manager" and
                (pid == own or "submitted" in state["records"].get(pid,{})) else None))
        token = session.setdefault("csrf", secrets.token_hex(32))
        return jsonify(version=VERSION, period=period, rev=state["rev"], actor=dict(name=people[0]["name"] if role == "resource" and people else name,role=role), csrf=token,
                       people=output, projects=projects, activities=ACTIVITIES, past=past,
                       resource_locked=role=="resource" and bool(people and people[0].get("manager_oid")),
                       config=cal if role == "manager" else None,
                       fee=fee if role == "manager" else None, fiscal=fy, year=start.year,
                       fiscal_years=sorted({fy, fiscal_year(today), *(fiscal_year(bounds(key)[0]) for key in saved_periods)}))
    finally:
        db.close()


@app.after_request
def response_headers(response):
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "same-origin"
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
        "img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'self'"
    )
    if request.path.startswith(("/api/", "/auth/")):
        response.headers["Cache-Control"] = "no-store"
    return response


def create_admin(username, name):
    if not re.fullmatch(r"[a-z0-9._@+-]{1,120}", username):
        raise SystemExit("Nome utente non valido.")
    password = getpass.getpass("Password (almeno 12 caratteri): ")
    if not 12 <= len(password) <= 256 or password != getpass.getpass("Ripeti password: "):
        raise SystemExit("Password non valida o conferma diversa.")
    db = open_db()
    try:
        db.execute("INSERT INTO accounts VALUES (?,?,?,?,?)",
                   (username,generate_password_hash(password),uuid4().hex,"manager",name))
        db.commit()
    except sqlite3.IntegrityError:
        raise SystemExit("Nome utente già in uso.") from None
    finally:
        db.close()


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    actions = cli.add_subparsers(dest="command")
    admin = actions.add_parser("create-admin")
    admin.add_argument("username")
    admin.add_argument("--name", required=True)
    workbook = actions.add_parser("import-excel")
    workbook.add_argument("path", type=Path)
    args = cli.parse_args()
    if args.command == "create-admin":
        create_admin(args.username.strip().lower(), args.name)
    elif args.command == "import-excel":
        from import_workbook import import_workbook

        try:
            users, projects = import_workbook(args.path,open_db,get,put)
        except (ValueError,OSError) as exc:
            cli.exit(1,f"Importazione interrotta. {exc}\n")
        print(f"Importazione completata. {users} nuove risorse, {projects} nuove commesse.")
    else:
        app.run(port=int(os.getenv("PORT", "8000")))
