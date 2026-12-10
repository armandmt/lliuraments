# Lliuraments CLI

A minimal command-line interface for the Lliuraments data.

## Requirements

- Node.js 20 or higher
- No dependencies and no web server

## Configuration

Settings are read from `cli/settings.env`. Copy `cli/settings.env.example` to
`cli/settings.env` and fill in `OPENAI_API_KEY` before running.

## Ask a question

Pass the question after `--` so npm forwards it to the program:

```sh
cd cli
npm start -- "Quantes pràctiques té pendents Aitana?"
```

The program sends the question to the model, executes any function calls it
requests, and prints the final answer. If the question is empty, it shows the
usage instead.

You can also run the script directly from any directory:

```sh
node cli/src/app.js "Quantes pràctiques té pendents Aitana?"
```
