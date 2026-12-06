# Trip-Sure — AI Travel Planning Chatbot

Trip-Sure is a web chatbot that plans trips. You describe a trip in plain language, and a chain of LangGraph agents looks up live flights, searches for hotels, and returns a day-by-day itinerary with an estimated budget.

## How it works

Each request runs through four agents in order:

```
START → flight_agent → hotel_agent → itinerary_agent → final_agent → END
```

| Agent | What it does |
|---|---|
| `flight_agent` | Finds the destination airport from your message and fetches live flights from the Aviationstack API |
| `hotel_agent` | Searches the web for hotel suggestions with Tavily |
| `itinerary_agent` | Uses an LLM to write a practical itinerary from the flight and hotel results |
| `final_agent` | Writes the final answer: trip summary, flights, hotels, day-by-day plan, budget and recommendations |

The LLM is `openai/gpt-oss-120b`, served by Groq. Each conversation is saved in PostgreSQL by thread ID, using the LangGraph Postgres checkpointer.

## Tech stack

- **Agents:** LangGraph, LangChain, Groq
- **Tools:** Aviationstack (flights), Tavily (web search)
- **Backend:** FastAPI and Uvicorn
- **Frontend:** Jinja2 template with plain HTML, CSS and JavaScript
- **Storage:** PostgreSQL
- **Deployment:** Docker

## Project structure

```
trip-sure/
├── app.py              # FastAPI app: routes and startup
├── backend.py          # LangGraph agents, graph and Postgres checkpointer
├── tools/
│   ├── flight_tool.py  # Aviationstack flight search
│   └── tavily_tool.py  # Tavily web search
├── templates/
│   └── index.html      # Chat UI
├── static/
│   ├── script.js
│   └── style.css
├── test.py
├── requirements.txt
├── Dockerfile
└── .dockerignore
```

## Prerequisites

- Python 3.12 or later
- A PostgreSQL database that accepts SSL connections (for example, Render PostgreSQL)
- API keys for [Groq](https://console.groq.com), [Tavily](https://tavily.com) and [Aviationstack](https://aviationstack.com)

## Environment variables

Create a `.env` file in the project root:

```env
GROQ_API_KEY=your_groq_api_key
TAVILY_API_KEY=your_tavily_api_key
AVIATIONSTACK_API_KEY=your_aviationstack_api_key
DATABASE_URL=postgresql://user:password@host:5432/dbname
DEFAULT_ORIGIN_IATA=DAC   # optional: departure airport used when none is given (default: DAC)
```

`.env` is listed in both `.gitignore` and `.dockerignore`, so it is never committed or copied into the Docker image.

> **Note:** The app adds `sslmode=require` to `DATABASE_URL` unless the URL already sets an `sslmode`. For a local database without SSL, add `?sslmode=disable` to the URL.

## Run locally

```bash
python -m venv .venv
# Windows
.venv\Scripts\activate
# macOS / Linux
source .venv/bin/activate

pip install -r requirements.txt
python app.py
```

Open http://127.0.0.1:8000.

## Run with Docker

```bash
docker build -t trip-sure .
docker run --env-file .env -p 8000:8000 trip-sure
```

Open http://localhost:8000.

If PostgreSQL runs on your own machine, change `localhost` in `DATABASE_URL` to `host.docker.internal`. Inside the container, `localhost` means the container itself.

The image runs as a non-root user and has a health check that calls `/health`.

## API

| Method | Path | Description |
|---|---|---|
| `GET` | `/` | Chat UI |
| `GET` | `/health` | Health check; returns `{"status": "ok"}` |
| `POST` | `/api/chat` | Sends a message to the travel agents |

Example request:

```bash
curl -X POST http://localhost:8000/api/chat \
  -H "Content-Type: application/json" \
  -d '{"message": "Plan a 5-day trip to Japan in March on a mid-range budget"}'
```

Request body:

```json
{
  "message": "Plan a 5-day trip to Japan",
  "thread_id": "optional — send the thread_id from an earlier reply to continue that conversation"
}
```

Response fields: `thread_id`, `answer`, `flight_results`, `hotel_results`, `itinerary` and `llm_calls`.

## Limitations

- The Aviationstack API returns flight schedules but often no ticket prices, so budget figures are estimates.
- Hotel suggestions come from web search results, not live availability.
