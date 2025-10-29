## Aurora Voice Receptionist

Aurora is an AI voice receptionist for Horizon Dental Studio built with Next.js 16, Tailwind CSS, and the Web Speech API. It captures live speech from callers, routes their requests to an OpenAI-powered concierge, and replies using speech synthesis.

### Prerequisites

Create a `.env.local` file and provide an OpenAI API key:

```bash
OPENAI_API_KEY=sk-your-key
```

Without a key, the assistant falls back to a scripted response.

### Local Development

First, run the development server:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

### Available Scripts

- `npm run dev` – start the development server
- `npm run build` – create a production build
- `npm start` – run the production build locally
- `npm run lint` – lint the project
