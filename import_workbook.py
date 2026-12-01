import math
import re
import unicodedata
from uuid import uuid4

from openpyxl import load_workbook
from werkzeug.security import generate_password_hash


def text(value):
    return " ".join(str(value).split()) if value is not None else ""


def amount(value, label, maximum=10**10):
    if type(value) not in (int, float) or not math.isfinite(value) or not 0 <= value <= maximum:
        raise ValueError(f"{label}: valore numerico non valido.")
    return value


def login_name(name):
    ascii_name = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()
    return ".".join(re.sub(r"[^a-zA-Z0-9]", "", word).lower() for word in ascii_name.split())


def read_workbook(path):
    workbook = load_workbook(path, read_only=True, data_only=True)
    try:
        reports = [name for name in workbook.sheetnames if re.fullmatch(r"20\d\d_\d+_Report", name)]
        if len(reports) != 1 or "Dati" not in workbook.sheetnames:
            raise ValueError("Il file deve contenere un foglio annuale _Report e il foglio Dati.")
        report = reports[0]
        rows = workbook[report].values
        headers, units = next(rows), tuple(next(rows))
        expected_headers = {0:"Cliente",1:"Cliente Finale",2:"Contratto",3:"Descrizione",
                            6:"%Realizzazione prevista",7:"Corrisp. Proposta",8:"Caricato"}
        if any(text(headers[index]) != label for index,label in expected_headers.items()):
            raise ValueError("Le colonne del foglio Report non corrispondono al modello.")
        rates = {}
        fee = None
        for row in workbook["Dati"].values:
            label = text(row[0]).casefold()
            if label == "segreteria":
                fee = amount(row[1], "Costo segreteria", 10000)
            elif label and not label.startswith("tbd"):
                rates[label] = amount(row[1], "Tariffa oraria", 10000)
        people, columns = {}, {}
        for index, (name, unit) in enumerate(zip(headers, units)):
            label = text(name)
            if text(unit) != "H" or not label or label.casefold().startswith("tbd") or label == "Totale":
                continue
            username = login_name(label)
            if username in people or not re.fullmatch(r"[a-z0-9]+(?:\.[a-z0-9]+)*", username):
                raise ValueError("Nome utente ambiguo nel foglio Report.")
            people[username] = dict(name=label, username=username,
                                    rate=amount(rates.get(label.casefold()), "Tariffa oraria", 10000))
            columns[index] = username
        projects = {}
        for index, row in enumerate(rows, start=3):
            direct, final, code, name = map(text, row[:4])
            if not (code or name) and (not (direct or final) or direct.casefold() == "total"):
                continue
            if not (code and name and (direct or final)) or code.casefold() in projects:
                raise ValueError(f"Commessa incompleta o duplicata alla riga {index}.")
            assigned = [username for col,username in columns.items()
                        if type(row[col]) in (int,float) and row[col] > 0]
            projects[code.casefold()] = dict(client=final or direct,name=name,description=name,code=code,user_code=code,
                value=amount(row[7], f"Corrispettivo alla riga {index}"),
                prior=amount(0 if row[8] is None else row[8], f"Caricato alla riga {index}"),
                realization=amount(row[6], f"Realization alla riga {index}", 1),
                closed=False, resources=assigned)
        if not people or not projects:
            raise ValueError("Il file non contiene risorse o commesse importabili.")
        return int(report[:4]), fee, people, projects
    finally:
        workbook.close()


def import_workbook(path, open_db, get, put):
    year, fee, people, projects = read_workbook(path)
    db = open_db()
    try:
        db.execute("BEGIN IMMEDIATE")
        config = get(db, "catalogue", {"people": [], "projects": []})
        existing_people = {p["username"].casefold():p for p in config["people"] if p.get("username")}
        existing_people.update({p["import_username"]:p for p in config["people"] if p.get("import_username")})
        ids = {}
        new_users = new_projects = 0
        for username, person in people.items():
            existing = existing_people.get(username)
            if existing:
                if not existing.get("archived"):
                    ids[username] = existing["id"]
                continue
            if db.execute("SELECT 1 FROM accounts WHERE username=?", (username,)).fetchone():
                raise ValueError("Un nome utente del file è già utilizzato da un account separato.")
            identifier = uuid4().hex
            password = "".join(char for char in person["name"] if char.isalnum()) + "2026"
            db.execute("INSERT INTO accounts VALUES (?,?,?,?,?)",
                       (username, generate_password_hash(password), identifier, "resource", person["name"]))
            config["people"].append(dict(**person, id=identifier, oid=identifier, import_username=username, daily=8, target=50))
            ids[username] = identifier
            new_users += 1
        existing_codes = {p["code"].casefold() for p in config["projects"]}
        for code, project in projects.items():
            if code in existing_codes:
                continue
            resources = [ids[username] for username in project["resources"] if username in ids]
            config["projects"].append(dict(project, id=uuid4().hex, resources=resources))
            new_projects += 1
        if new_users or new_projects:
            config["rev"] = config.get("rev",0)+1
            put(db,"catalogue",config)
        if fee is not None and get(db,f"fiscal-fee:{year}",get(db,f"fee:{year}")) is None:
            put(db,f"fiscal-fee:{year}",fee)
        db.commit()
        return new_users, new_projects
    finally:
        db.close()
