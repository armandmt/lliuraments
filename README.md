# Lliuraments

Lliuraments és una aplicació web perquè un docent faci el seguiment dels
lliuraments de pràctiques d'una classe. Mostra una matriu amb una fila per alumne
i una columna per pràctica.

Permet:

- Consultar els estats **Lliurat**, **Tard** i **Pendent**, amb les dates de lliurament.
- Veure els totals de cada alumne i el progrés de cada pràctica: nombre i
  percentatge de lliuraments, dies restants o dies de retard.
- Marcar un lliurament triant-ne la data. Un cop marcat queda bloquejat;
  per corregir-lo cal esborrar-lo amb confirmació i tornar-lo a marcar.
- Afegir, editar i esborrar alumnes i pràctiques. Abans d'esborrar-los,
  l'aplicació avisa de quants lliuraments es perdran.

## Requisits

- Node.js amb suport per a mòduls ES, `node --test` i `fetch` global.
  Es recomana una versió LTS vigent; `package.json` no fixa una versió mínima.
- npm i un navegador web modern.

No hi ha dependències externes ni cap pas de compilació; no cal executar
`npm install`.

## Engegar l'aplicació

Des de l'arrel del repositori:

```sh
npm start
```

Obre <http://localhost:3000> al navegador. Mantén el terminal obert mentre
utilitzes l'aplicació i prem `Ctrl+C` per aturar el servidor.

El port per defecte és el 3000 i es pot canviar amb la variable d'entorn `PORT`.

## Executar les proves

Des de l'arrel del repositori:

```sh
npm test
```

Executa la suite amb `node --test`, sense haver d'engegar l'aplicació ni obrir
un navegador. Inclou proves de lògica, de l'API i de la interfície amb un doble
de DOM mínim. Les proves de l'API utilitzen fitxers temporals i un port assignat
automàticament; no modifiquen `data/lliuraments.json`.

## Estructura del repositori

```text
lliuraments/
├── .agents/
│   ├── agents/              # Orquestrador, programador i revisor
│   ├── commands/            # Ordres dels fluxos de tasques
│   └── skills/              # Regles de disseny i revisió
├── AGENTS.md                # Regles del projecte i dels agents
├── README.md
├── PLAN.md                  # Pla del producte i tauler de tasques Markdown
├── opencode.json            # Configuració d'OpenCode
├── package.json             # Mòduls ES i ordres start/test
├── server.js                # Servidor HTTP i API, amb mòduls natius de Node.js
├── data/
│   └── lliuraments.json     # Dades persistents
├── docs/
│   └── tasks.json           # Tauler de tasques JSON
├── tasks/                   # Especificacions de tasques Markdown
├── webs/                    # Fitxers que rep el navegador
│   ├── index.html
│   ├── styles.css
│   ├── main.js              # Interfície i crides a l'API
│   └── lliuraments.js       # Lògica pura compartida amb el servidor
└── tests/
    ├── lliuraments.test.mjs # Lògica
    ├── api.test.mjs         # API i persistència
    └── main.test.mjs        # Interfície
```

## Dades i persistència

Les dades es desen a **`data/lliuraments.json`**, fora de la carpeta web.
La interfície les consulta i les modifica a través de l'API. El servidor
llegeix el fitxer en cada petició de dades i desa els canvis amb una escriptura
atòmica: primer un fitxer temporal i després un canvi de nom.

El format conté tres llistes:

- `students`: alumnes amb `id`, `name` i `group`.
- `practices`: pràctiques amb `id`, `title` i `dueDate`.
- `deliveries`: lliuraments amb `studentId`, `practiceId` i `date`.

Els identificadors són enters i les dates es desen com `YYYY-MM-DD`; a la
interfície es mostren com `DD/MM/AAAA`. Si no hi ha cap lliurament per a una
parella alumne–pràctica, l'estat és pendent. Els estats i els totals es calculen,
no es desen.

Exemple reduït amb dades fictícies:

```json
{
  "students": [{ "id": 1, "name": "Alumne de prova", "group": "2H" }],
  "practices": [{ "id": 1, "title": "Pràctica de prova", "dueDate": "2026-12-15" }],
  "deliveries": [{ "studentId": 1, "practiceId": 1, "date": "2026-12-14" }],
  "idCounters": { "students": 1, "practices": 1 }
}
```

`idCounters` conserva el darrer identificador assignat de cada col·lecció
per evitar reutilitzar-lo després d'una baixa. Els fitxers antics sense aquest
camp es poden llegir: els comptadors s'inicialitzen a partir dels identificadors
existents en el primer canvi desat correctament. No es poden recuperar els
identificadors esborrats abans d'aquesta inicialització.

## API

Les rutes són relatives a `http://localhost:3000`. Els cossos de les peticions
`POST` i `PUT` són JSON; cal enviar `Content-Type: application/json`.
Les peticions `DELETE` no porten cos.

| Mètode | Ruta | Acció i cos de la petició |
|---|---|---|
| `GET` | `/api/data` | Obtenir totes les dades. També admet `HEAD`. |
| `POST` | `/api/students` | Afegir un alumne: `{ "name": "Nom", "group": "2H" }`. |
| `PUT` | `/api/students/:id` | Editar un alumne: `{ "name": "Nom", "group": "2H" }`. |
| `DELETE` | `/api/students/:id` | Esborrar l'alumne i els seus lliuraments. |
| `POST` | `/api/practices` | Afegir una pràctica: `{ "title": "Títol", "dueDate": "2026-12-15" }`. |
| `PUT` | `/api/practices/:id` | Editar una pràctica: `{ "title": "Títol", "dueDate": "2026-12-15" }`. |
| `DELETE` | `/api/practices/:id` | Esborrar la pràctica i els seus lliuraments. |
| `POST` | `/api/deliveries` | Marcar un lliurament: `{ "studentId": 1, "practiceId": 1, "date": "2026-12-14" }`. |
| `DELETE` | `/api/deliveries/:studentId/:practiceId` | Desfer un lliurament. |

Les operacions correctes retornen `200` amb totes les dades actualitzades.
Els errors retornen un objecte `{ "error": "missatge" }`: `400` per dades
invàlides, `404` per una ruta o un element inexistent, `405` per un mètode no
admès i `409` si el lliurament ja estava marcat. Els errors de lectura o
interns retornen `500`.

## Ús local i privacitat

**És una eina per a un sol usuari, sense login ni control d'accés, pensada
per executar-se a l'ordinador del docent. No la publiquis a internet amb
dades reals d'alumnes.**

El servidor no restringeix explícitament l'escolta a `localhost`: evita
exposar-ne el port a altres equips o a internet. El fitxer de dades conté
informació de l'alumnat; no el comparteixis ni el publiquis en un repositori
accessible a tercers.

## Desenvolupament amb agents

El projecte es desenvolupa amb agents. Les regles de treball, els rols i els
fluxos de tasques estan documentats a [AGENTS.md](AGENTS.md); les definicions
dels agents, les ordres i les habilitats són a `.agents/`.
