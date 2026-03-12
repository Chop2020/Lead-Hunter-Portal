import twilio from "twilio";

let twilioClient: twilio.Twilio | null = null;

function getClient(): twilio.Twilio {
  if (!twilioClient) {
    const accountSid = process.env.TWILIO_ACCOUNT_SID;
    const authToken = process.env.TWILIO_AUTH_TOKEN;
    if (!accountSid || !authToken) {
      throw new Error("Twilio credentials not configured. Please set up the Twilio integration in Settings.");
    }
    twilioClient = twilio(accountSid, authToken);
  }
  return twilioClient;
}

function toE164(number: string): string {
  const digits = number.replace(/[^0-9+]/g, "");
  if (digits.startsWith("+")) return digits;
  if (digits.startsWith("1") && digits.length === 11) return "+" + digits;
  return "+1" + digits;
}

export async function sendSms(to: string, body: string): Promise<{ sid: string; status: string; to: string; from: string }> {
  const client = getClient();
  const rawFrom = process.env.TWILIO_PHONE_NUMBER;
  if (!rawFrom) {
    throw new Error("Twilio phone number not configured. Set TWILIO_PHONE_NUMBER in environment.");
  }

  const formattedFrom = toE164(rawFrom);
  const formattedTo = toE164(to);

  console.log(`[sms] Sending from=${formattedFrom} to=${formattedTo} body="${body.substring(0, 60)}..."`);

  const message = await client.messages.create({
    body,
    from: formattedFrom,
    to: formattedTo,
  });

  console.log(`[sms] Twilio response: sid=${message.sid} status=${message.status} errorCode=${message.errorCode ?? "none"} errorMessage=${message.errorMessage ?? "none"}`);

  if (message.errorCode) {
    throw new Error(`Twilio error ${message.errorCode}: ${message.errorMessage}`);
  }

  return { sid: message.sid, status: message.status, to: formattedTo, from: formattedFrom };
}

export async function checkSmsStatus(sid: string): Promise<{ sid: string; status: string; errorCode: number | null; errorMessage: string | null }> {
  const client = getClient();
  const message = await client.messages(sid).fetch();
  return {
    sid: message.sid,
    status: message.status,
    errorCode: message.errorCode ?? null,
    errorMessage: message.errorMessage ?? null,
  };
}
