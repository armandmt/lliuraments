# T07 · Filter students by name

Depends on: T06 (done)

## Goal

Give the page one pure matcher, `filterStudents(data, query)`, that narrows the
student list of a snapshot to the students whose name contains the text the teacher
types, ignoring case and accents, so a later task can render only those rows without
touching the server or the data file.

## Context

GitHub issue #1, "Filtrar la taula d'alumnes pel nom"
(https://github.com/armandmt/lliuraments/issues/1), asks the page to filter the
delivery matrix by student name: case-insensitive, accent-insensitive, substring
matching, and working only on the snapshot already loaded from `GET /api/data`.
The pure logic of the app lives in `webs/lliuraments.js`, next to
`statusOf`, `studentTotals` and `practiceProgress`, and `webs/main.js` only renders.
This task delivers exactly one responsibility: the pure matcher and its unit test.
It adds no interface; the search field, the "Cap alumne coincideix amb el filtre."
message, the result counter and the `aria-live` region belong to a later task that
will call this function. The snapshot keeps its shape
`{ "practices", "students", "deliveries" }`, each student being `{ id, name, group }`.

## Do not

- Do not add the search field, its label, the empty-result message, the result
  counter or the `aria-live` region, and do not change `webs/index.html`,
  `webs/main.js` or `webs/styles.css`; the interface work is out of scope here.
- Do not change `renderMatrix`, the rendered matrix, the per-student totals or the
  per-practice progress footer.
- Do not add or change any server endpoint, route or the `GET /api/data` contract;
  `server.js` stays untouched.
- Do not filter by `group`, by delivery status or by practice, do not sort, paginate
  or search practice titles: only the student `name` is matched.
- Do not compute the match in `webs/main.js`.
- Do not edit `docs/tasks.json`, do not add dependencies, and do not modify
  `data/lliuraments.json`.

## Acceptance criteria

- Logic: `webs/lliuraments.js` exports `filterStudents(data, query)`, which returns a new array with the entries of `data.students` whose `name` contains `query`, in the original snapshot order. The match is case-insensitive and diacritic-insensitive in both directions: `"didac"` returns `"Dídac Puig"`, `"DÍDAC"` returns `"Didac Puig"`, `"sole"` returns `"Ester Solé"`, `"Solé"` returns `"Ester Sole"`, and `"MUNOZ"` returns `"Muñoz"`. It matches a substring anywhere in the name, not only a prefix. Only `name` is matched: a query equal to a student's `group` or `id` returns nothing. An empty, blank, whitespace-only, `undefined` or non-string `query` returns every student in the original order. A query that matches nobody returns an empty array. The function never mutates `data` or any object inside it, and it always returns a new array, even when every student matches.
- Tests: `npm test` passes. `tests/lliuraments.test.mjs` covers `filterStudents` applied to a fixture mixing plain and accented names (`"Didac Puig"`, `"Dídac Puig"`, `"Ester Solé"`, `"Muñoz"`, `"Aitana Ferrer"`), asserting substring matches in the middle of a name, both directions of the case and accent insensitivity, `"ferrer"` returning `"Aitana Ferrer"`, no match returning `[]`, and blank or missing queries returning all students in the original order. It also asserts that a student whose `group` matches the query is not returned, and that `data` is deeply unchanged after every call. `tests/api.test.mjs` and `tests/main.test.mjs` keep passing unchanged, and no test writes `data/lliuraments.json`.

## Tests

- Run `npm test`; the whole suite must be green.
- In `tests/lliuraments.test.mjs`, add the `filterStudents` cases listed in the
  acceptance criteria: substring matches anywhere in the name, case insensitivity
  in both directions, accent insensitivity in both directions, `"ferrer"`
  matching `"Aitana Ferrer"`, no match returning `[]`, and blank, whitespace-only
  and missing queries returning every student in the original order.
- In the same file, assert that only `name` is matched (a query matching a
  `group` returns nothing) and that the input snapshot is deeply unchanged after
  each call, including that the returned array is a new one.
- `tests/api.test.mjs` and `tests/main.test.mjs` stay untouched and keep passing;
  no test writes `data/lliuraments.json`.
