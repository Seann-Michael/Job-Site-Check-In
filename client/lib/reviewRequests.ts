import { apiFetch, isApiError } from "./api";
import { supabaseClient } from "./supabaseClient";
import { workspaceService } from "./workspaceService";

export interface ReviewRequestDetails {
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  projectName: string;
}

export interface ReviewRequestOutcome {
  ok: boolean;
  message: string;
}

/**
 * Save (or reuse) a review request and deliver it. Texts go out through the
 * server; email is handed to the operator's own mail app, because no email
 * sender is configured, and the message says so.
 */
export async function sendReviewRequest(
  method: "sms" | "email" | "both",
  message: string,
  details: ReviewRequestDetails,
  existing?: { id: string; status: string } | null,
): Promise<ReviewRequestOutcome> {
  // Wait for workspace init: a request stamped with no business is invisible
  // to the phone app and gives the customer's page no branding.
  const { currentBusinessId } = await workspaceService.whenReady();
  if (!currentBusinessId) {
    return {
      ok: false,
      message:
        "No active business workspace, so the review request can't be saved. Reload the page and try again.",
    };
  }

  const wantsText = method === "sms" || method === "both";
  const wantsEmail = method === "email" || method === "both";
  let requestId = existing?.id ?? null;

  if (existing) {
    // Re-queue an expired row. It becomes "sent" only when a sender delivers it.
    if (existing.status === "expired") {
      const { error } = await supabaseClient
        .from("review_requests")
        .update({ status: "scheduled", scheduled_for: new Date().toISOString() })
        .eq("id", existing.id);
      if (error) {
        return { ok: false, message: `Could not update the review request: ${error.message}` };
      }
    }
  } else {
    const { data, error } = await supabaseClient
      .from("review_requests")
      .insert({
        customer_name: details.customerName,
        customer_phone: details.customerPhone,
        project_name: details.projectName || "Project",
        status: "scheduled",
        scheduled_for: new Date().toISOString(),
        business_id: currentBusinessId,
      })
      .select("id")
      .single();
    if (error || !data?.id) {
      return {
        ok: false,
        message: `Could not save the review request: ${error?.message ?? "no id returned"}`,
      };
    }
    requestId = String(data.id);
  }

  const reviewLink = `${window.location.origin}/review/${requestId}`;
  let finalMessage = message;
  if (!finalMessage.includes(reviewLink)) {
    finalMessage = finalMessage.includes("[review link]")
      ? finalMessage.replace("[review link]", reviewLink)
      : `${finalMessage} ${reviewLink}`;
  }

  let textProblem: string | null = null;
  if (wantsText) {
    try {
      const res = await apiFetch<{ success?: boolean; error?: string }>(
        "/api/twilio/review-request",
        {
          method: "POST",
          body: {
            to: details.customerPhone,
            businessName: workspaceService.getCurrentBusinessName() || "us",
            customerName: details.customerName,
            projectName: details.projectName || "Project",
            reviewLink,
            businessId: currentBusinessId,
            requestId,
          },
        },
      );
      if (res?.success !== true) textProblem = res?.error ?? "The text was not sent.";
    } catch (err) {
      const info = isApiError(err)
        ? (err.details as { reason?: string; error?: string } | null)
        : null;
      textProblem =
        info?.reason === "opted_out"
          ? "That number replied STOP, so no further messages can be sent to it."
          : info?.reason === "not_configured"
            ? "Texting isn't set up for this account yet. Contact support to turn it on."
            : (info?.error ?? (err instanceof Error ? err.message : "The text could not be sent."));
    }
  }

  if (wantsEmail) {
    const subject = `Review Request for ${details.projectName || "your project"}`;
    window.open(
      `mailto:${details.customerEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(finalMessage)}`,
    );
  }

  if (textProblem) return { ok: false, message: textProblem };
  if (wantsText && wantsEmail) {
    return { ok: true, message: "Text sent. Finish the email in the mail app that just opened." };
  }
  if (wantsText) return { ok: true, message: "Review request sent." };
  return {
    ok: true,
    message: "Request saved. Finish sending the email in the mail app that just opened.",
  };
}
