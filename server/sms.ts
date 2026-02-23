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

export async function sendSms(to: string, body: string): Promise<void> {
  const client = getClient();
  const from = process.env.TWILIO_PHONE_NUMBER;
  if (!from) {
    throw new Error("Twilio phone number not configured. Set TWILIO_PHONE_NUMBER in environment.");
  }

  let formattedTo = to.replace(/[^0-9+]/g, "");
  if (!formattedTo.startsWith("+")) {
    formattedTo = "+1" + formattedTo;
  }

  await client.messages.create({
    body,
    from,
    to: formattedTo,
  });
}
