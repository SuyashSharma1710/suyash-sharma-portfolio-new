"use server";

import { siteConfig } from "../../content/site";

export interface ContactFormState {
  success?: boolean;
  message?: string;
  errors?: {
    name?: string[];
    email?: string[];
    scope?: string[];
    message?: string[];
  };
}

export async function submitContactForm(
  _prevState: ContactFormState,
  formData: FormData
): Promise<ContactFormState> {
  const honeypot = formData.get("_hp") as string;
  // If honeypot is filled, silent reject (bot detected)
  if (honeypot) {
    return { success: true, message: "Message received." };
  }

  const name = (formData.get("name") as string || "").trim();
  const email = (formData.get("email") as string || "").trim();
  const scope = (formData.get("scope") as string || "").trim();
  const message = (formData.get("message") as string || "").trim();

  const errors: ContactFormState["errors"] = {};

  if (!name || name.length < 2) {
    errors.name = ["Please provide your name (at least 2 characters)."];
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!email || !emailRegex.test(email)) {
    errors.email = ["Please provide a valid email address."];
  }

  if (!message || message.length < 10) {
    errors.message = ["Message must be at least 10 characters long."];
  }

  if (Object.keys(errors).length > 0) {
    return {
      success: false,
      message: "Please correct the highlighted errors.",
      errors,
    };
  }

  const resendApiKey = process.env.RESEND_API_KEY;
  if (!resendApiKey) {
    console.error("[CONTACT_FORM_ERROR] RESEND_API_KEY is not configured.");
    return {
      success: false,
      message: `Contact delivery is temporarily unavailable. Please email ${siteConfig.social.email} directly.`,
    };
  }

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: process.env.CONTACT_FROM_EMAIL || "Portfolio Contact <onboarding@resend.dev>",
        to: [siteConfig.social.email],
        reply_to: email,
        subject: `[Portfolio] ${scope || "Inquiry"} from ${name}`,
        text: `Name: ${name}\nEmail: ${email}\nScope: ${scope}\n\n${message}`,
      }),
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      console.error("[CONTACT_FORM_ERROR] Resend API failed:", response.status, detail);
      return {
        success: false,
        message: `Failed to send your message. Please email ${siteConfig.social.email} directly.`,
      };
    }

    return {
      success: true,
      message: "Thank you for reaching out. Your message has been dispatched successfully.",
    };
  } catch (err) {
    console.error("[CONTACT_FORM_ERROR] Network error:", err);
    return {
      success: false,
      message: `Network error while sending. Please email ${siteConfig.social.email} directly.`,
    };
  }
}
