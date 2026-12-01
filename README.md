# KPMG Allocate Tool

Applicazione per la compilazione e la convalida delle ore per quindicina. Le risorse compilano le schede sui progetti assegnati. Gli amministratori gestiscono progetti, assegnazioni e anagrafica, simulano gli impatti sul budget e convalidano le ore.

## Configurazione

Usare Python 3.10 o successivo.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python app.py create-admin nome.utente --name "Nome Cognome"
```

Su Windows usare `py -m venv .venv` e sostituire `.venv/bin/python` con `.venv\Scripts\python.exe`. Il comando richiede la password interattivamente.

L’app parte con un’anagrafica vuota. L’amministratore crea i profili risorsa con credenziali individuali in **Anagrafica**, configura i progetti e assegna le risorse. In **Calendario** registra le festività e il costo orario di segreteria per l’anno di riferimento. L’SSO aziendale è previsto per una release successiva.

### Avvio locale

Su Windows, aprire la cartella del repository in Visual Studio o VS Code e usare il terminale PowerShell.

```powershell
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe app.py create-admin nome.utente --name "Nome Cognome"
$env:ALLOCATE_HTTPS = "0"
.\.venv\Scripts\python.exe app.py
```

Creare l’amministratore una sola volta. Su macOS o Linux, dopo la configurazione usare `ALLOCATE_HTTPS=0 .venv/bin/python app.py`. Aprire [l’app locale](http://127.0.0.1:8000).

### Flusso di test

1. Accedere come amministratore. In **Anagrafica**, creare una risorsa con nome utente e password iniziale, creare un progetto e assegnarlo alla risorsa. In **Calendario**, selezionare l’anno, scegliere i giorni di festività e chiusura nei diversi mesi, impostare il costo di segreteria e salvare.
2. Accedere con l’account della risorsa. In **Le mie ore**, compilare e inviare la scheda della quindicina. La scheda di inserimento e le ore validate dal manager sono visibili nella stessa pagina.
3. Accedere di nuovo come amministratore e aprire **Simulatore mese**. Le ore inviate sono già disponibili per la quindicina selezionata. Modificare le ore, controllare il budget e premere **Conferma e convalida**.
4. In **Ore Risorse**, confrontare le ore inviate nella scheda a sinistra e quelle confermate nella scheda a destra. Ogni risorsa occupa una riga dedicata. Sugli schermi stretti le schede si dispongono una sotto l’altra.

Le viste occupano l’intera finestra e il riquadro in basso a sinistra mostra la versione in esecuzione. I dati di test restano in `data/allocate.sqlite` tra i riavvii.

### Esecuzione su server

Usare un server WSGI dietro HTTPS. Impostare `SESSION_SECRET` con un valore casuale segreto e persistente e lasciare attivi i cookie sicuri (configurazione predefinita). Il database SQLite deve risiedere su un disco persistente con backup, accessibile solo all’account del servizio. Usare la stessa variabile `ALLOCATE_DB` per il server e per il comando di creazione del primo amministratore. Il percorso predefinito è `data/allocate.sqlite`.

## Regole operative

- Una quindicina va dal giorno 1 al 15 o dal giorno 16 a fine mese. Il sistema ricava le ore attese dal calendario e dalle ore giornaliere di ciascuna risorsa.
- La chargeability è la quota delle ore su commessa rispetto alle ore attese. Il sistema fissa target, ore attese e costo al momento della convalida.
- Il costo di ciascuna riga è ore × (tariffa oraria × realization + costo orario di segreteria). Il caricato iniziale del contratto rappresenta il saldo anteriore allo storico gestito nell’app. L’anno fiscale coincide con l’anno solare.
- La convalida richiede la quadratura delle ore e la configurazione annuale. Il simulatore segnala gli sforamenti economici e il sistema conserva separatamente le ore inviate e quelle convalidate.
