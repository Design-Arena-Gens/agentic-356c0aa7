import { NextRequest, NextResponse } from "next/server";

type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

const fallbackReply =
  "Thanks for reaching Horizon Dental Studio. Our lead coordinator will reach out shortly to confirm your appointment. Could you leave your name, best contact number, and preferred time?";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { messages?: ChatMessage[] };
    const messages = body.messages?.filter(
      (message): message is ChatMessage =>
        Boolean(message?.content) &&
        ["system", "user", "assistant"].includes(message.role)
    );

    if (!messages || messages.length === 0) {
      return NextResponse.json(
        { error: "Missing conversation payload." },
        { status: 400 }
      );
    }

    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ content: fallbackReply, fallback: true });
    }

    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        messages,
        temperature: 0.5,
        max_tokens: 320,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`OpenAI error: ${response.status} ${errorText}`);
    }

    const data = (await response.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const content = data.choices?.[0]?.message?.content?.trim();

    if (!content) {
      throw new Error("The assistant returned an empty response.");
    }

    return NextResponse.json({ content });
  } catch (error) {
    console.error(error);
    return NextResponse.json(
      {
        content: fallbackReply,
        fallback: true,
        error:
          error instanceof Error
            ? error.message
            : "Unexpected error reaching the assistant.",
      },
      { status: 200 }
    );
  }
}
