"use client";

import {
  FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

type VoicePhase = "idle" | "listening" | "processing";

interface SpeechRecognitionAlternative {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResult {
  readonly length: number;
  readonly isFinal: boolean;
  item(index: number): SpeechRecognitionAlternative;
  [index: number]: SpeechRecognitionAlternative;
}

interface SpeechRecognitionResultList {
  readonly length: number;
  item(index: number): SpeechRecognitionResult;
  [index: number]: SpeechRecognitionResult;
}

interface SpeechRecognitionEvent extends Event {
  readonly resultIndex: number;
  readonly results: SpeechRecognitionResultList;
}

interface SpeechRecognitionErrorEvent extends Event {
  readonly error: string;
  readonly message?: string;
}

interface SpeechRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognition;

declare global {
  interface Window {
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
    SpeechRecognition?: SpeechRecognitionConstructor;
  }
}

type Message = {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  createdAt: number;
};

const receptionistPersona =
  "You are Aurora, a warm and efficient AI receptionist for Horizon Dental Studio. " +
  "Greet callers, confirm their name and phone number, gather the reason for their visit, " +
  "offer appointment slots between 9am-5pm Monday to Friday, and answer common questions " +
  "about services, insurance, and location. Keep responses concise, friendly, and proactive.";

export default function Home() {
  const [phase, setPhase] = useState<VoicePhase>("idle");
  const [transcript, setTranscript] = useState("");
  const [messages, setMessages] = useState<Message[]>([
    {
      id: crypto.randomUUID(),
      role: "assistant",
      content:
        "Hi, this is Aurora with Horizon Dental Studio. How can I help you today?",
      createdAt: Date.now(),
    },
  ]);
  const [error, setError] = useState<string | null>(null);
  const [isSpeechSupported, setIsSpeechSupported] = useState(false);
  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const transcriptRef = useRef("");

  const canSpeak = useMemo(
    () => typeof window !== "undefined" && "speechSynthesis" in window,
    []
  );

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    const speechRecognitionCtor = window.SpeechRecognition ?? window.webkitSpeechRecognition;
    if (speechRecognitionCtor) {
      setIsSpeechSupported(true);
      const recognition = new speechRecognitionCtor();
      recognition.lang = "en-US";
      recognition.interimResults = true;
      recognition.continuous = false;
      recognition.maxAlternatives = 1;
      recognitionRef.current = recognition;
    } else {
      setIsSpeechSupported(false);
    }
  }, []);

  const speak = useCallback(
    (text: string) => {
      if (!canSpeak) {
        return;
      }
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = "en-US";
      utterance.rate = 1;
      utterance.pitch = 1;
      window.speechSynthesis.speak(utterance);
    },
    [canSpeak]
  );

  const stopListening = useCallback(() => {
    recognitionRef.current?.stop();
    setPhase("processing");
  }, []);

  const sendToAssistant = useCallback(
    async (history: Message[]) => {
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;
      try {
        const payload = {
          messages: [
            { role: "system", content: receptionistPersona },
            ...history.map(({ role, content }) => ({ role, content })),
          ],
        };
        const response = await fetch("/api/voice-agent", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error(`Assistant error: ${response.statusText}`);
        }

        const data: { content: string; fallback?: boolean } = await response.json();
        setMessages((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            role: "assistant",
            content: data.content,
            createdAt: Date.now(),
          },
        ]);
        speak(data.content);
      } catch (err) {
        const fallback =
          "I'm sorry, I had trouble connecting just now. Could you please repeat that or leave your contact information?";
        setMessages((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            role: "assistant",
            content: fallback,
            createdAt: Date.now(),
          },
        ]);
        speak(fallback);
        setError(err instanceof Error ? err.message : "Unexpected error");
      } finally {
        setPhase("idle");
        setTranscript("");
      }
    },
    [speak]
  );

  const handleStart = useCallback(() => {
    setError(null);
    if (!recognitionRef.current) {
      setError("Speech recognition is not supported in this browser.");
      return;
    }
    setPhase("listening");
    transcriptRef.current = "";
    setTranscript("");

    const recognition = recognitionRef.current;
    recognition.onresult = (event) => {
      const { resultIndex } = event;
      const transcriptChunk = event.results[resultIndex][0].transcript.trim();
      transcriptRef.current = transcriptChunk;
      setTranscript(transcriptChunk);
    };
    recognition.onerror = (event) => {
      setError(event.error === "no-speech" ? "I didn't catch that." : event.error);
      stopListening();
    };
    recognition.onend = () => {
      const finalTranscript = transcriptRef.current.trim();
      if (finalTranscript) {
        const userMessage: Message = {
          id: crypto.randomUUID(),
          role: "user",
          content: finalTranscript,
          createdAt: Date.now(),
        };
        const updatedHistory = [...messages, userMessage];
        setMessages(updatedHistory);
        setPhase("processing");
        void sendToAssistant(updatedHistory);
      } else {
        setPhase("idle");
      }
    };
    recognition.start();
  }, [messages, sendToAssistant, stopListening]);

  const handleManualSubmit = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const formData = new FormData(event.currentTarget);
      const input = (formData.get("message") as string)?.trim();
      if (!input) {
        return;
      }
      event.currentTarget.reset();
      const userMessage: Message = {
        id: crypto.randomUUID(),
        role: "user",
        content: input,
        createdAt: Date.now(),
      };
      const updatedHistory = [...messages, userMessage];
      setMessages(updatedHistory);
      setPhase("processing");
      await sendToAssistant(updatedHistory);
    },
    [messages, sendToAssistant]
  );

  useEffect(() => {
    if (!canSpeak) {
      return;
    }
    return () => {
      window.speechSynthesis.cancel();
    };
  }, [canSpeak]);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <div className="mx-auto flex min-h-screen w-full max-w-5xl flex-col gap-8 px-6 py-12">
        <header className="flex flex-col gap-2 border-b border-white/10 pb-6">
          <p className="text-sm uppercase tracking-[0.3em] text-sky-400">
            Aurora Reception
          </p>
          <h1 className="text-4xl font-semibold text-white sm:text-5xl">
            AI Voice Receptionist
          </h1>
          <p className="max-w-2xl text-base text-slate-300">
            Handle inbound calls, collect caller details, and schedule dentistry visits
            with a natural, engaging voice workflow. Start the microphone to begin the
            conversation or type a message.
          </p>
        </header>

        <main className="grid flex-1 gap-6 lg:grid-cols-[1.5fr_1fr]">
          <section className="flex h-full flex-col gap-4 rounded-3xl border border-white/5 bg-slate-900/50 p-6 shadow-2xl shadow-slate-900/40">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-medium uppercase tracking-[0.25em] text-slate-400">
                  Call status
                </p>
                <p className="text-lg font-semibold text-sky-300">
                  {phase === "idle" && "Waiting for caller"}
                  {phase === "listening" && "Listening…"}
                  {phase === "processing" && "Preparing a reply…"}
                </p>
              </div>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={handleStart}
                  disabled={!isSpeechSupported || phase === "listening"}
                  className="inline-flex items-center gap-2 rounded-full bg-sky-500 px-5 py-2 text-sm font-semibold text-white transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400"
                >
                  <span className="inline-block h-2 w-2 rounded-full bg-white" />
                  {phase === "listening" ? "Listening…" : "Start Voice"}
                </button>
                <button
                  type="button"
                  onClick={stopListening}
                  disabled={phase !== "listening"}
                  className="inline-flex items-center gap-2 rounded-full border border-white/10 px-5 py-2 text-sm font-semibold text-white transition hover:bg-white/10 disabled:cursor-not-allowed disabled:border-white/5 disabled:text-slate-500"
                >
                  Stop
                </button>
              </div>
            </div>

            {!isSpeechSupported && (
              <div className="rounded-2xl border border-amber-500/20 bg-amber-500/10 p-4 text-sm text-amber-200">
                Voice capture is unavailable in this browser. Use the text input below to
                chat with the receptionist.
              </div>
            )}

            {transcript && (
              <div className="rounded-2xl border border-white/5 bg-black/20 p-4">
                <p className="text-xs uppercase tracking-[0.25em] text-slate-400">
                  Live transcript
                </p>
                <p className="mt-2 text-lg text-white">{transcript}</p>
              </div>
            )}

            <div className="flex-1 overflow-hidden rounded-2xl border border-white/5 bg-slate-950/40">
              <div className="flex h-full flex-col gap-4 overflow-y-auto p-5">
                {messages.map((message) => (
                  <article
                    key={message.id}
                    className={`max-w-[90%] rounded-2xl px-5 py-4 text-sm leading-[1.6] ${
                      message.role === "assistant"
                        ? "self-start bg-slate-800/80 text-slate-100"
                        : message.role === "user"
                          ? "self-end bg-sky-500/90 text-white"
                          : "self-start border border-white/10 bg-transparent text-slate-300"
                    }`}
                  >
                    <p className="text-xs uppercase tracking-[0.25em] text-white/60">
                      {message.role === "assistant"
                        ? "Aurora"
                        : message.role === "user"
                          ? "Caller"
                          : "System"}
                    </p>
                    <p className="mt-2 whitespace-pre-line text-base">{message.content}</p>
                  </article>
                ))}
              </div>
            </div>

            <form
              onSubmit={handleManualSubmit}
              className="flex items-center gap-3 rounded-full border border-white/10 bg-slate-950/70 px-4 py-2"
            >
              <input
                type="text"
                name="message"
                placeholder="Type a message to Aurora…"
                className="flex-1 bg-transparent text-sm text-white outline-none placeholder:text-slate-500"
                autoComplete="off"
              />
              <button
                type="submit"
                className="rounded-full bg-sky-500 px-4 py-1.5 text-sm font-semibold text-white transition hover:bg-sky-400"
              >
                Send
              </button>
            </form>

            {error && (
              <p className="text-xs text-rose-300">
                {error}. Try again or refresh the page if it persists.
              </p>
            )}
          </section>

          <aside className="flex h-full flex-col gap-4 rounded-3xl border border-white/5 bg-slate-900/30 p-6">
            <div>
              <h2 className="text-lg font-semibold text-white">Playbook</h2>
              <p className="mt-2 text-sm text-slate-300">
                Aurora confirms the caller&apos;s name and contact details, gathers their
                reason for calling, and books an appointment if needed. She can answer FAQs
                about insurance, whitening, cleanings, and directions.
              </p>
            </div>
            <div className="rounded-2xl border border-white/5 bg-slate-950/40 p-4 text-sm text-slate-300">
              <p className="font-semibold text-white">Suggested prompts</p>
              <ul className="mt-3 space-y-2">
                <li className="rounded-xl bg-slate-900/60 px-3 py-2">
                  “I&apos;d like to schedule a cleaning next Thursday morning.”
                </li>
                <li className="rounded-xl bg-slate-900/60 px-3 py-2">
                  “Do you take Delta Dental PPO insurance?”
                </li>
                <li className="rounded-xl bg-slate-900/60 px-3 py-2">
                  “What&apos;s the address and parking situation?”
                </li>
              </ul>
            </div>
            <div className="rounded-2xl border border-white/5 bg-slate-950/40 p-4 text-sm text-slate-300">
              <p className="font-semibold text-white">Call outcomes</p>
              <p className="mt-2">
                Aurora logs every conversation in the transcript, highlights questions she
                cannot answer, and prompts the caller to leave contact details if the
                conversation disconnects.
              </p>
            </div>
          </aside>
        </main>
      </div>
    </div>
  );
}
