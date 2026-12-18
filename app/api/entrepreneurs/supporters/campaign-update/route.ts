import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export async function POST(request: NextRequest) {
  const authorization = request.headers.get("authorization") ?? "";
  if (!authorization.startsWith("Bearer ")) {
    return NextResponse.json({ error: "Sign in again to send an update." }, { status: 401 });
  }

  const { data: { user } } = await supabaseAdmin.auth.getUser(authorization.slice(7));
  if (!user) {
    return NextResponse.json({ error: "Sign in again to send an update." }, { status: 401 });
  }

  const input = await request.json().catch(() => null);
  const applicationId = typeof input?.applicationId === "string" ? input.applicationId : "";
  const subject = typeof input?.subject === "string" ? input.subject.trim() : "";
  const body = typeof input?.body === "string" ? input.body.trim() : "";
  if (!/^\d+$/.test(applicationId) || !subject || subject.length > 200 ||
      /[\r\n]/.test(subject) || !body || body.length > 5000) {
    return NextResponse.json({ error: "Enter a subject and message within the indicated limits." }, { status: 400 });
  }

  const { data: contacts, error } = await supabaseAdmin
    .from("epew_entrepreneur_communication_contacts")
    .select("id,business_code,email,prospect_name")
    .eq("entrepreneur_user_id", user.id)
    .eq("entrepreneur_application_id", applicationId)
    .eq("weekly_follow_up_enabled", true)
    .is("opted_out_at", null)
    .order("id");
  if (error) return NextResponse.json({ error: "Could not load recipients." }, { status: 500 });

  const addresses = new Set([user.email?.trim().toLowerCase()]);
  const scheduledFor = new Date().toISOString();
  const messages = [];
  for (const contact of contacts ?? []) {
    const email = contact.email?.trim().toLowerCase();
    if (!email || !contact.business_code || addresses.has(email) ||
        contact.prospect_name?.trim().toLowerCase() === user.user_metadata?.full_name?.trim?.().toLowerCase()) continue;
    addresses.add(email);
    const id = createHash("sha256")
      .update(JSON.stringify([user.id, applicationId, email, subject, body]))
      .digest("hex")
      .slice(0, 32);
    messages.push({
      id,
      contact_id: contact.id,
      entrepreneur_user_id: user.id,
      business_code: contact.business_code,
      message_type: "campaign_update",
      sender_voice: "entrepreneur",
      language: "en",
      subject,
      body,
      delivery_status: "queued",
      scheduled_for: scheduledFor,
    });
  }

  if (messages.length === 0) {
    return NextResponse.json({ error: "No eligible email recipients for this business." }, { status: 400 });
  }
  const { data: queued, error: queueError } = await supabaseAdmin
    .from("epew_entrepreneur_communication_messages")
    .upsert(messages, { onConflict: "id", ignoreDuplicates: true })
    .select("id");
  if (queueError) return NextResponse.json({ error: "Could not queue the update." }, { status: 500 });

  return NextResponse.json({ queued: queued?.length ?? 0, eligible: messages.length });
}
