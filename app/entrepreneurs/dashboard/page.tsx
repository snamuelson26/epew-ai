"use client";

import { supportLink } from "@/lib/entrepreneurs/supportLink";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";

type AppointmentResponse = {
  success: boolean;
  applicationId?: number;
  appointment: {
    id: string;
    type: string;
    status: string | null;
    scheduledAt: string | null;
    provider: string | null;
    joinUrl: string | null;
  } | null;
  coach: {
    id: string | null;
    name: string | null;
  } | null;
  recovery: {
    status: string | null;
    noShowDetectedAt: string | null;
    recoveryStartedAt: string | null;
    recoveryDeadlineAt: string | null;
    nextRequiredAction: string | null;
    rescheduledAt: string | null;
    closedAt: string | null;
  } | null;
  controls?: {
    canJoin: boolean;
    joinUrl: string | null;
    canChange: boolean;
    changeHref: string | null;
    canReschedule: boolean;
    rescheduleHref: string | null;
  };
  action: {
    type:
      | "join_meeting"
      | "change_appointment"
      | "reschedule_appointment"
      | "scheduling_in_progress"
      | "appointment_completed"
      | "recovery_closed"
      | "waiting_for_appointment"
      | "choose_appointment"
      | "meeting_in_progress";
    label: string;
    href: string | null;
  };
};

type Entrepreneur = {
  id: string | number;
  user_id?: string | null;
  entrepreneur_code?: string | null;
  business_code?: string | null;
  public_business_id?: string | null;
  source_application_id?: number | null;
  full_name?: string | null;
  business_name?: string | null;
  email?: string | null;
  phone?: string | null;
  coach_name?: string | null;
  assigned_coach_name?: string | null;
  current_stage?: string | null;
  ibos_status?: string | null;
  funding_goal?: number | null;
  status?: string | null;
  review_status?: string | null;
  application_decision?: string | null;
  qualification_status?: string | null;
  interview_status?: string | null;
  interview_date?: string | null;
  interview_time?: string | null;
  interview_type?: string | null;
  questionnaire_status?: string | null;
  campaign_slug?: string | null;
  campaign_status?: string | null;
  campaign_visitors?: number | null;
  campaign_shares?: number | null;
  community_units_supported?: number | null;
  community_units_required?: number | null;
  units_supported?: number | null;
  units_required?: number | null;
  leadership_credit?: number | null;
  referred_supporters?: number | null;
  referred_units_for_others?: number | null;
  vision_score?: number | null;
  community_leader_status?: string | null;
};

function businessAccountCode(app: Entrepreneur) {
  const match = String(app.business_name || "").match(/\b[A-Z]{2,6}-\d{2,6}\b/i);
  if (match) return match[0].toUpperCase();
  return String(app.public_business_id || app.business_code || app.entrepreneur_code || `Application ${app.id}`);
}

export default function EntrepreneurDashboardPage() {
  const [entrepreneur, setEntrepreneur] = useState<Entrepreneur | null>(null);
  const [applications, setApplications] = useState<Entrepreneur[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [appointment, setAppointment] = useState<AppointmentResponse | null>(null);
  const [appointmentLoading, setAppointmentLoading] = useState(true);

  async function loadEntrepreneur() {
    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError) {
        setMessage(userError.message);
        setLoading(false);
        return;
      }

      if (!user) {
        setMessage("Please log in to access your entrepreneur dashboard.");
        setLoading(false);
        return;
      }

      const { data, error } = await supabase
        .from("entrepreneur_applications")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });

      if (error) {
        setMessage(error.message);
        setLoading(false);
        return;
      }

      const applicationRows = (data || []) as Entrepreneur[];
      const applicationIds = applicationRows.map((row) => Number(row.id)).filter(Number.isFinite);
      const { data: registryRows } = applicationIds.length
        ? await supabase
            .from("entrepreneurs")
            .select("source_application_id,public_business_id,business_code,entrepreneur_code,campaign_slug,campaign_status,campaign_visitors,campaign_shares,community_units_supported,community_units_required,units_supported,units_required,leadership_credit,referred_units_for_others,vision_score,current_stage,status")
            .in("source_application_id", applicationIds)
        : { data: [] };
      const registryByApplication = new Map(
        (registryRows || []).map((row) => [Number(row.source_application_id), row]),
      );
      const rows = applicationRows.map((row) => ({
        ...row,
        ...(registryByApplication.get(Number(row.id)) || {}),
        id: row.id,
      }));
      setApplications(rows);

      if (!rows.length) {
        setMessage("We could not find your entrepreneur application. Please contact welcome@epew.us for assistance.");
        setLoading(false);
        return;
      }

      const requestedId =
        typeof window !== "undefined"
          ? new URLSearchParams(window.location.search).get("applicationId")
          : null;

      const selected =
        rows.find((row) => String(row.id) === String(requestedId || "")) || rows[0];

      // The dashboard itself must never wait on the appointment service. This is
      // especially important after a Pre-Qualification Interview is completed:
      // application 45 can render immediately while appointment details load
      // independently in the appointment card.
      setEntrepreneur(selected);
      setLoading(false);

      void (async () => {
        try {
          const controller = new AbortController();
          const timeout = window.setTimeout(() => controller.abort(), 30000);
          try {
            const appointmentResponse = await fetch(
              `/api/entrepreneurs/appointment?applicationId=${encodeURIComponent(String(selected.id))}`,
              {
                method: "GET",
                credentials: "include",
                cache: "no-store",
                signal: controller.signal,
              },
            );

            const appointmentData = (await appointmentResponse.json()) as AppointmentResponse;

            if (appointmentResponse.ok && appointmentData.success) {
              setAppointment(appointmentData);
            } else {
              console.error("Unable to load entrepreneur appointment:", appointmentData);
              setAppointment(null);
            }
          } finally {
            window.clearTimeout(timeout);
          }
        } catch (appointmentError) {
          console.error("Unable to load entrepreneur appointment:", appointmentError);
          setAppointment(null);
        } finally {
          setAppointmentLoading(false);
        }
      })();
    } catch (error) {
      console.error("Unable to load entrepreneur dashboard:", error);
      setMessage(error instanceof Error ? error.message : "Unable to load your entrepreneur dashboard.");
      setLoading(false);
    }
  }

  useEffect(() => {
    // The dashboard is client-authenticated, so its first data load starts after mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadEntrepreneur();
  }, []);

  function switchBusiness(applicationId: string) {
    const params = new URLSearchParams(window.location.search);
    params.set("applicationId", applicationId);
    window.location.href = `/entrepreneurs/dashboard?${params.toString()}`;
  }

  const accountSelector =
    applications.length > 1 && entrepreneur ? (
      <section className="rounded-2xl border border-blue-200 bg-white p-5 shadow">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-lg font-extrabold text-[#10246f]">Business Account</h2>
            <p className="mt-1 text-sm text-slate-600">Choose the business account you want to manage.</p>
          </div>
          <select
            value={String(entrepreneur.id)}
            onChange={(event) => switchBusiness(event.target.value)}
            className="min-w-72 rounded-xl border border-slate-300 bg-white px-4 py-3 font-bold text-slate-900"
          >
            {applications.map((app) => (
              <option key={String(app.id)} value={String(app.id)}>
                {businessAccountCode(app)} — {String(app.business_name || "Business").replace(/\s*[—–-]?\s*[A-Z]{2,6}-\d{2,6}\s*$/i, "")}
              </option>
            ))}
          </select>
        </div>
      </section>
    ) : null;

  const campaignSlug = entrepreneur?.campaign_slug || entrepreneur?.entrepreneur_code || entrepreneur?.id || "";
  const campaignUrl = supportLink(entrepreneur?.public_business_id || entrepreneur?.business_code || entrepreneur?.entrepreneur_code);
  const shareText = `Please support ${entrepreneur?.business_name || "my business"} through EPEW. Participation is voluntary.\n${campaignUrl}`;
  const unitsSupported = Number(entrepreneur?.community_units_supported ?? entrepreneur?.units_supported ?? 0);
  const unitsRequired = Number(entrepreneur?.community_units_required ?? entrepreneur?.units_required ?? 20);
  const progress = unitsRequired > 0 ? Math.min(100, Math.round((unitsSupported / unitsRequired) * 100)) : 0;
  const hasReachedGoal = unitsSupported >= unitsRequired;

  const visionScore = useMemo(() => {
    if (!entrepreneur) return 0;
    const shares = Number(entrepreneur.campaign_shares || 0);
    const visitors = Number(entrepreneur.campaign_visitors || 0);
    const units = Number(entrepreneur.community_units_supported ?? entrepreneur.units_supported ?? 0);
    const credit = Number(entrepreneur.leadership_credit || 0);
    const calculatedScore = shares * 5 + visitors + units * 10 + credit * 2;
    return Math.min(100, Math.max(calculatedScore, Number(entrepreneur.vision_score || 0)));
  }, [entrepreneur]);

  async function copyCampaignLink() {
    try {
      await navigator.clipboard.writeText(campaignUrl);
      setMessage("Support link copied. You can paste it into a text message.");
    } catch {
      setMessage("Unable to copy the link. Please copy it manually.");
    }
  }

  async function shareSupport() {
    if (!campaignUrl) return;
    try {
      if (navigator.share) await navigator.share({ title: entrepreneur?.business_name || "Support my business", text: shareText });
      else { await navigator.clipboard.writeText(shareText); setMessage("Support message and link copied."); }
      await recordShare();
    } catch (error) {
      if ((error as DOMException)?.name !== "AbortError") setMessage("Unable to share. Please copy the support link below.");
    }
  }

  async function handleLogout() {
    setMessage("");
    const { error } = await supabase.auth.signOut();
    if (error) {
      setMessage("Unable to log out. Please try again.");
      return;
    }
    window.location.href = "/entrepreneurs/login";
  }

  async function recordShare() {
    if (!entrepreneur) return;
    const newShares = Number(entrepreneur.campaign_shares || 0) + 1;
    const newVisionScore = Math.min(100, visionScore + 5);
    const { error } = await supabase
      .from("entrepreneur_applications")
      .update({ campaign_shares: newShares, vision_score: newVisionScore })
      .eq("id", entrepreneur.id);
    if (error) {
      setMessage(error.message);
      return;
    }
    setEntrepreneur({ ...entrepreneur, campaign_shares: newShares, vision_score: newVisionScore });
    setMessage("Campaign share recorded. Keep building your community.");
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-slate-100 p-6">
        <p className="text-slate-600">Loading entrepreneur dashboard...</p>
      </main>
    );
  }

  if (!entrepreneur) {
    return (
      <main className="min-h-screen bg-slate-100 p-6">
        <div className="mx-auto max-w-4xl rounded-2xl bg-white p-8 shadow">
          <h1 className="text-2xl font-bold text-slate-900">Entrepreneur Dashboard</h1>
          <p className="mt-3 text-slate-600">{message}</p>
          <Link href="/entrepreneurs/login" className="mt-6 inline-flex rounded-xl bg-[#10246f] px-6 py-3 font-bold text-white transition hover:bg-green-700">
            Login to Your Entrepreneur Portal
          </Link>
        </div>
      </main>
    );
  }

  const applicationStatus = entrepreneur.status ?? "Pending Review";
  const normalizedApplicationStatus = applicationStatus.trim().toLowerCase();
  const normalizedApplicationDecision = String(entrepreneur.application_decision || "").trim().toLowerCase();
  const isOrgdhPartner = String(entrepreneur.business_name || "").trim().toLowerCase().includes("orgdh network");
  const businessApprovalReached = normalizedApplicationDecision === "approved" || [
    "approved",
    "campaign ready",
    "business idea development",
    "business idea development approved",
    "business development approved",
  ].includes(normalizedApplicationStatus);
  const isPreQualification =
    !businessApprovalReached && (
      applicationStatus === "Pending Review" ||
      applicationStatus === "Application Received" ||
      applicationStatus === "Application Under Review" ||
      applicationStatus === "Coach Assigned" ||
      applicationStatus === "Personal Coach Assigned" ||
      applicationStatus === "Interview Scheduled" ||
      applicationStatus === "Business Idea Development" ||
      applicationStatus === "Qualification Review"
    );

  if (isPreQualification) {
    const interviewState = String(entrepreneur.interview_status || "").trim().toLowerCase();
    const preQualificationCompleted = interviewState === "completed";
    const preQualificationScheduled = interviewState === "scheduled";
    const questionnaireCompleted = String(entrepreneur.questionnaire_status || "").trim().toLowerCase() === "completed";
    const shouldSchedulePreQualification = questionnaireCompleted && ["pending", "ready to schedule", "ready_to_schedule"].includes(interviewState);
    const coachAssigned = Boolean(entrepreneur.assigned_coach_name || entrepreneur.coach_name);
    const appointmentStatus = appointment?.appointment?.status?.toLowerCase() ?? null;
    const appointmentAction = appointment?.action ?? null;
    const normalizedReviewStatus = String(entrepreneur.review_status || "").trim().toLowerCase();
    const qualificationSchedulingReadyByApplication = [
      "ready for qualification interview",
      "ready to schedule qualification interview",
      "ready for first approval meeting",
    ].includes(normalizedReviewStatus);
    const firstApprovalReady = preQualificationCompleted && (
      appointmentAction?.type === "choose_appointment" ||
      qualificationSchedulingReadyByApplication
    );
    const qualificationScheduleHref =
      appointmentAction?.href ||
      `/entrepreneurs/availability?applicationId=${encodeURIComponent(String(entrepreneur.id))}`;
    const firstApprovalScheduled = preQualificationCompleted && Boolean(
      appointment?.appointment && ["scheduled", "ready_to_start", "in_progress", "completed"].includes(
        String(appointment.appointment.status || "").toLowerCase(),
      ),
    );
    const firstApprovalCompleted = preQualificationCompleted && appointmentAction?.type === "appointment_completed";
    const normalizedCampaignStatus = String(entrepreneur.campaign_status || "").trim().toLowerCase();
    const businessApproved = businessApprovalReached;
    const qualificationReviewActive = firstApprovalCompleted && !businessApproved;
    const campaignActivated = normalizedCampaignStatus === "active";
    const invitationLinkAvailable = campaignActivated && Boolean(entrepreneur.campaign_slug);
    const businessIdeaDevelopmentInProgress = normalizedApplicationStatus === "business idea development";
    const businessIdeaDevelopmentApproved = [
      "business idea development approved",
      "business development approved",
    ].includes(normalizedApplicationStatus);
    const businessIdeaDevelopmentReady = invitationLinkAvailable && !businessIdeaDevelopmentInProgress && !businessIdeaDevelopmentApproved;
    const applicationReviewCompleted = questionnaireCompleted && (
      shouldSchedulePreQualification || preQualificationScheduled || preQualificationCompleted
    );
    const scheduledAt = appointment?.appointment?.scheduledAt ? new Date(appointment.appointment.scheduledAt) : null;
    const scheduledDateTime =
      scheduledAt && !Number.isNaN(scheduledAt.getTime())
        ? new Intl.DateTimeFormat("en-US", {
            weekday: "long",
            month: "long",
            day: "numeric",
            year: "numeric",
            hour: "numeric",
            minute: "2-digit",
            timeZoneName: "short",
            timeZone: "America/New_York",
          }).format(scheduledAt)
        : null;
    const isNoShow = appointmentStatus === "no_show";
    const isSchedulingReview = appointmentAction?.type === "scheduling_in_progress";
    const displayedStepCompleted = appointment?.appointment ? firstApprovalCompleted : preQualificationCompleted;
    const preQualificationHeroMessage = firstApprovalReady
      ? "Your Pre-Qualification Interview is completed. You may now schedule your Qualification Interview with your Personal Coach."
      : preQualificationCompleted
      ? "Your Pre-Qualification Interview has been completed successfully. EPEW is reviewing your interview information and preparing it for your Personal Coach."
      : preQualificationScheduled
        ? "Your Pre-Qualification Interview is scheduled. Please be available at the scheduled time. Your EPEW Coach Assistant will contact you by phone."
        : shouldSchedulePreQualification
          ? "Please schedule your appointment for your Pre-Qualification Interview."
          : "Your application has been received successfully and is currently under review.";

    const journeySteps = [
      { label: "Registration Completed", complete: true, active: false },
      {
        label: questionnaireCompleted ? "Questionnaire Completed" : "Fill Out Your Questionnaire",
        complete: questionnaireCompleted,
        active: !questionnaireCompleted,
      },
      {
        label: applicationReviewCompleted ? "Application Completed" : "Application Review",
        complete: applicationReviewCompleted,
        active: questionnaireCompleted && !applicationReviewCompleted,
      },
      {
        label: coachAssigned ? "Personal Coach Assigned" : "Personal Coach Assignment",
        complete: coachAssigned,
        active: applicationReviewCompleted && !coachAssigned,
      },
      {
        label: preQualificationCompleted
          ? "Pre-Qualification Completed"
          : preQualificationScheduled
            ? "Pre-Qualification Scheduled"
            : "Schedule Your Pre-Qualification Interview",
        complete: preQualificationCompleted,
        active: shouldSchedulePreQualification || preQualificationScheduled,
      },
      {
        label: firstApprovalCompleted
          ? "Qualification Interview Is Completed"
          : firstApprovalScheduled
            ? "Qualification Interview Is Scheduled"
            : firstApprovalReady
              ? "Schedule Your Qualification Interview"
              : "Qualification Interview",
        complete: firstApprovalCompleted,
        active: firstApprovalReady || (firstApprovalScheduled && !firstApprovalCompleted),
      },
      {
        label: businessApproved ? "Business Approved for Up to $100,000" : "Qualification Review",
        complete: businessApproved,
        active: qualificationReviewActive,
      },
      {
        label: invitationLinkAvailable
          ? "Campaign Activated & Invitation Link Available"
          : campaignActivated
            ? "Campaign Activated — Invitation Link Preparing"
            : "Campaign & Invitation Link",
        complete: invitationLinkAvailable,
        active: businessApproved && !invitationLinkAvailable,
      },
      {
        label: businessIdeaDevelopmentApproved
          ? "Business Idea Development Approved"
          : businessIdeaDevelopmentInProgress
            ? "Business Idea Development in Progress"
            : businessIdeaDevelopmentReady
              ? "Schedule Your Business Idea Development Meeting"
              : "Business Idea Development Meeting",
        complete: businessIdeaDevelopmentApproved,
        active: businessIdeaDevelopmentReady || businessIdeaDevelopmentInProgress,
      },
    ];

    return (
      <main className="min-h-screen bg-[#f4f7fb] p-6 md:p-10">
        <div className="mx-auto max-w-6xl space-y-6">
          {accountSelector}
          <Link href={`/entrepreneurs/supporter-payments?applicationId=${encodeURIComponent(String(entrepreneur.id))}`} className="inline-block rounded-xl bg-blue-900 px-5 py-3 font-bold text-white">My Supporters &amp; Payments</Link>
          <Link href={`/entrepreneurs/whatsapp-interview?applicationId=${encodeURIComponent(String(entrepreneur.id))}`} className="inline-block rounded-xl bg-green-700 px-5 py-3 font-bold text-white">WhatsApp interviews: calls, text and voice notes</Link>
          {message && <div className="rounded-2xl border border-blue-200 bg-blue-50 p-4 text-blue-800">{message}</div>}

          <section className="rounded-3xl bg-gradient-to-r from-[#1f7cf0] via-[#168fb7] to-[#078443] p-8 text-white shadow-xl md:p-10">
            <div className="grid gap-8 md:grid-cols-[280px_1fr] md:items-center">
              <div className="flex justify-center md:justify-start">
                <img src="/images/epew-ede-ibos-logo.png" alt="EPEW EDE IBOS Platform" className="h-auto w-full max-w-[260px] brightness-110" />
              </div>
              <div className="flex min-w-0 flex-col">
                <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
                  <div>
                    <p className="mb-2 text-lg font-extrabold tracking-widest text-lime-300">WELCOME TO THE EPEW-EDE-IBOS PROGRAM</p>
                    <h1 className="text-3xl font-extrabold md:text-5xl">Your Entrepreneur Development Ecosystem (EDE) Journey</h1>
                  </div>
                  <button type="button" onClick={handleLogout} className="inline-flex shrink-0 items-center justify-center self-start rounded-xl bg-white px-6 py-3 text-lg font-extrabold text-[#10246f] shadow transition hover:bg-red-50 hover:text-red-700">Logout</button>
                </div>
                <p className="mt-5 max-w-4xl text-lg leading-relaxed text-white/90">{preQualificationHeroMessage}</p>
              </div>
            </div>
          </section>

          <section className="rounded-3xl bg-white p-6 shadow">
            <h2 className="mb-5 text-2xl font-extrabold text-[#10246f]">Your Current Journey</h2>
            <div className="grid gap-4 md:grid-cols-2">
              {journeySteps.map((step) => (
                <div key={step.label} className={`rounded-2xl border p-4 font-bold ${step.complete ? "border-green-300 bg-green-50 text-green-800" : step.active ? "border-blue-400 bg-blue-50 text-blue-900" : "border-gray-200 bg-gray-50 text-gray-500"}`}>
                  {step.complete ? "✅" : step.active ? "🔵" : "⬜"} {step.label}
                  {step.active ? <span className="ml-2 text-xs font-extrabold uppercase tracking-wide">Current step</span> : null}
                </div>
              ))}
            </div>
          </section>

          {(!preQualificationCompleted || firstApprovalScheduled || firstApprovalCompleted || isNoShow || isSchedulingReview) && <section className={`rounded-3xl border-2 p-6 shadow-lg md:p-8 ${isNoShow ? "border-red-300 bg-red-50" : displayedStepCompleted ? "border-green-300 bg-green-50" : "border-blue-200 bg-white"}`}>
            <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex-1">
                <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-center">
                  <img src="/images/epew-ede-ibos-logo.png" alt="EPEW EDE IBOS Platform" className="h-auto w-full max-w-[150px]" />
                  <div className="flex flex-wrap items-center gap-3">
                    <h2 className="text-2xl font-extrabold text-[#10246f] md:text-3xl">{preQualificationCompleted && appointment?.appointment ? "Qualification Interview" : "Pre-Qualification Interview"}</h2>
                    {isNoShow && <span className="rounded-full bg-red-600 px-4 py-1 text-sm font-extrabold uppercase tracking-wide text-white">Missed — Action Required</span>}
                    {displayedStepCompleted && <span className="rounded-full bg-green-700 px-4 py-1 text-sm font-extrabold uppercase tracking-wide text-white">Completed</span>}
                    {isSchedulingReview && <span className="rounded-full bg-amber-500 px-4 py-1 text-sm font-extrabold uppercase tracking-wide text-white">Rescheduling</span>}
                  </div>
                </div>

                {firstApprovalReady ? (
                  <div className="space-y-3">
                    <p className="text-xl font-extrabold text-green-800">Your Qualification Interview is ready to be scheduled.</p>
                    <p className="leading-relaxed text-gray-700">Choose a convenient appointment time to meet with your Personal Coach in English.</p>
                  </div>
                ) : preQualificationCompleted && appointment?.appointment ? (
                  <div className="space-y-3">
                    <p className="text-xl font-extrabold text-gray-900">{appointment.appointment.type || "Qualification Interview"}</p>
                    {scheduledDateTime && <p className="text-lg font-bold text-gray-800">📅 {scheduledDateTime}</p>}
                    <p className="text-gray-700"><span className="font-bold">Meeting Status:</span> {appointment.appointment.status?.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase()) || "Being Prepared"}</p>
                  </div>
                ) : preQualificationCompleted ? (
                  <div className="space-y-3">
                    <p className="text-xl font-extrabold text-green-800">Interview completed successfully.</p>
                    {entrepreneur.interview_date && entrepreneur.interview_time && (
                      <p className="text-lg font-bold text-gray-800">📅 {entrepreneur.interview_date} at {entrepreneur.interview_time.slice(0, 5)} ET</p>
                    )}
                    <p className="leading-relaxed text-gray-700">Your answers have been saved. EPEW is reviewing your interview and preparing your information for your Personal Coach.</p>
                  </div>
                ) : appointmentLoading ? (
                  <p className="text-gray-600">Loading your appointment...</p>
                ) : appointment?.appointment ? (
                  <div className="space-y-3">
                    <p className="text-xl font-extrabold text-gray-900">{appointment.appointment.type || "Pre-Qualification Interview"}</p>
                    {scheduledDateTime && <p className="text-lg font-bold text-gray-800">📅 {scheduledDateTime}</p>}
                    <p className="text-gray-700"><span className="font-bold">Meeting Status:</span> {isNoShow ? "Missed / No Show" : isSchedulingReview ? "Scheduling In Progress" : appointment.appointment.status?.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase()) || "Being Prepared"}</p>
                  </div>
                ) : (
                  <div>
                    <p className="text-lg font-bold text-gray-800">Your Pre-Qualification Interview is ready to be scheduled.</p>
                    <p className="mt-2 leading-relaxed text-gray-600">Choose a convenient appointment time to complete your EPEW Pre-Qualification Interview.</p>
                  </div>
                )}
              </div>

              {!appointmentLoading && (firstApprovalReady || firstApprovalScheduled || !preQualificationCompleted) && (
                <div className="flex shrink-0 flex-col gap-3 sm:flex-row lg:flex-col">
                  {firstApprovalReady && <Link href={qualificationScheduleHref} className="inline-flex items-center justify-center rounded-xl bg-[#10246f] px-7 py-4 text-center text-lg font-extrabold text-white shadow transition hover:bg-green-700">Schedule Your Qualification Interview</Link>}
                  {firstApprovalScheduled && appointment?.controls?.canJoin && appointment.controls.joinUrl && <a href={appointment.controls.joinUrl} className="inline-flex items-center justify-center rounded-xl bg-green-700 px-7 py-4 text-center text-lg font-extrabold text-white shadow transition hover:bg-green-800">Join Qualification Interview</a>}
                  {appointment?.controls?.canChange && appointment.controls.changeHref && <Link href={appointment.controls.changeHref} className="inline-flex items-center justify-center rounded-xl bg-[#10246f] px-7 py-4 text-center text-lg font-extrabold text-white shadow transition hover:bg-blue-800">{preQualificationCompleted ? "Re-schedule Your Qualification Interview" : "Re-schedule Your Pre-Qualification Interview"}</Link>}
                  {appointment?.controls?.canReschedule && appointment.controls.rescheduleHref && <Link href={appointment.controls.rescheduleHref} className="inline-flex items-center justify-center rounded-xl bg-red-600 px-7 py-4 text-center text-lg font-extrabold text-white shadow transition hover:bg-red-700">{preQualificationCompleted ? "Re-schedule Your Qualification Interview" : "Re-schedule Your Pre-Qualification Interview"}</Link>}
                  {!preQualificationCompleted && !appointment?.appointment && (
                    <Link href={`/entrepreneurs/availability?applicationId=${encodeURIComponent(String(entrepreneur.id))}`} className="inline-flex items-center justify-center rounded-xl bg-[#10246f] px-7 py-4 text-center text-lg font-extrabold text-white shadow transition hover:bg-green-700">Schedule Pre-Qualification Interview</Link>
                  )}
                </div>
              )}
            </div>
          </section>}

          <section className="grid gap-6 md:grid-cols-2">
            <div className="rounded-3xl bg-white p-6 shadow">
              <h2 className="text-2xl font-extrabold text-[#10246f]">Your Current Status</h2>
              <p className="mt-4 text-lg font-bold text-green-700">{preQualificationCompleted ? "Pre-Qualification Interview Completed" : preQualificationScheduled ? "Waiting for Pre-Qualification Interview" : applicationStatus}</p>
              {!preQualificationCompleted && <p className="mt-3 leading-relaxed text-gray-600">{preQualificationScheduled ? "Your appointment has been scheduled. Please be available at the selected date and time." : "Our team is reviewing your application and verification documents."}</p>}
            </div>
            <div className="rounded-3xl bg-white p-6 shadow">
              <h2 className="text-2xl font-extrabold text-[#10246f]">Your Next Action</h2>
              <p className="mt-4 leading-relaxed text-gray-700">{firstApprovalReady ? "Schedule your Qualification Interview with your Personal Coach." : firstApprovalScheduled ? "Be ready to attend your Qualification Interview at the confirmed time." : preQualificationCompleted ? "Please allow up to 24 hours for EPEW to complete the review. Your scheduling link will appear here automatically." : preQualificationScheduled ? "Be ready for your appointment. We will discuss your business idea and goal, target market and customer need, commitment and readiness, what you have already prepared, and what support you still need before meeting with your Personal Coach." : "Schedule and complete your Pre-Qualification Interview so EPEW can prepare your information for your Personal Coach."}</p>
              {firstApprovalReady && (
                <Link href={qualificationScheduleHref} className="mt-6 inline-flex rounded-xl bg-[#10246f] px-6 py-3 font-bold text-white transition hover:bg-green-700">Schedule Your Qualification Interview</Link>
              )}
              {!preQualificationCompleted && (
                <Link href={`/entrepreneurs/availability?applicationId=${encodeURIComponent(String(entrepreneur.id))}`} className="mt-6 inline-flex rounded-xl bg-[#10246f] px-6 py-3 font-bold text-white transition hover:bg-green-700">{preQualificationScheduled ? "Re-schedule Your Pre-Qualification Interview" : "Schedule Pre-Qualification Interview"}</Link>
              )}
            </div>
          </section>

          <section className="rounded-3xl border-l-8 border-green-600 bg-white p-6 shadow">
            <h2 className="text-2xl font-extrabold text-[#10246f]">Invitation Link</h2>
            <p className="mt-3 text-lg leading-relaxed text-gray-700">Your personal invitation link will become available after your interview and successful qualification.</p>
          </section>
        </div>
      </main>
    );
  }

  const approvedCampaignAndInvitationAvailable = Boolean(campaignSlug);
  const approvedBusinessIdeaDevelopmentInProgress = normalizedApplicationStatus === "business idea development";
  const approvedBusinessIdeaDevelopmentApproved = [
    "business idea development approved",
    "business development approved",
  ].includes(normalizedApplicationStatus);

  return (
    <main className="min-h-screen bg-slate-100 p-6">
      <div className="mx-auto max-w-7xl space-y-6">
        {accountSelector}
          <Link href={`/entrepreneurs/supporter-payments?applicationId=${encodeURIComponent(String(entrepreneur.id))}`} className="inline-block rounded-xl bg-blue-900 px-5 py-3 font-bold text-white">My Supporters &amp; Payments</Link>
          <Link href={`/entrepreneurs/whatsapp-interview?applicationId=${encodeURIComponent(String(entrepreneur.id))}`} className="inline-block rounded-xl bg-green-700 px-5 py-3 font-bold text-white">WhatsApp interviews: calls, text and voice notes</Link>
        {message && <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-blue-800">{message}</div>}

        <section className="rounded-3xl bg-gradient-to-r from-blue-950 via-blue-900 to-green-700 p-10 text-white shadow-2xl">
          <p className="text-3xl font-black uppercase tracking-widest text-lime-300">{isOrgdhPartner ? "WELCOME TO ORGDH NETWORK" : "WELCOME TO IBOS"}</p>
          <h1 className="mt-2 text-4xl font-extrabold leading-none">{isOrgdhPartner ? "Promotion & Design Partner" : "I Am My Own Boss"}</h1>
          <p className="mt-3 text-3xl font-semibold text-white">{isOrgdhPartner ? <>Entrepreneurs → <span className="text-lime-300">Promotion</span> → <span className="text-white">Design</span> → <span className="text-lime-300">Growth</span></> : <>Community → <span className="text-lime-300">Leadership</span> → <span className="text-white">Business</span> → <span className="text-lime-300">Wealth</span></>}</p>
          <div className="mt-10 rounded-3xl border border-lime-400 bg-gradient-to-r from-slate-900/40 to-green-800/40 p-8">
            <h2 className="text-4xl font-black text-lime-300">🎉 CONGRATULATIONS!</h2>
            {isOrgdhPartner ? (
              <>
                <p className="mt-5 text-2xl font-semibold">ORGDH Network is active as an EPEW Partner Entrepreneur for</p>
                <div className="mt-2 text-5xl font-black text-lime-200 drop-shadow-lg">Business Promotion & Design</div>
                <p className="mt-4 text-2xl font-semibold">Supporters can participate weekly, monthly, or yearly.</p>
              </>
            ) : (
              <>
                <p className="mt-5 text-2xl font-semibold">Your business has been approved for funding of up to</p>
                <div className="mt-2 text-6xl font-black text-lime-200 drop-shadow-lg">$100,000</div>
                <p className="text-2xl font-semibold">through the Ekero Partners Empower Wealth Program.</p>
              </>
            )}
          </div>
        </section>

        <section className="rounded-2xl bg-white p-6 shadow">
          <h2 className="mb-4 text-xl font-bold text-slate-900">{isOrgdhPartner ? "Your Partner Entrepreneur Journey" : "Your Entrepreneur Journey"}</h2>
          <div className="grid gap-3 md:grid-cols-3">
            <JourneyStep label={isOrgdhPartner ? "Partner Registration Completed" : "Registration Completed"} done />
            <JourneyStep label={isOrgdhPartner ? "Promotion & Design Profile Completed" : "Questionnaire Completed"} done />
            <JourneyStep label={isOrgdhPartner ? "Partner Verification Completed" : "Application Completed"} done />
            <JourneyStep label={isOrgdhPartner ? "EPEW Partner Team Connected" : "Personal Coach Assigned"} done />
            <JourneyStep label={isOrgdhPartner ? "Partner Services Activated" : "Pre-Qualification Completed"} done />
            <JourneyStep label={isOrgdhPartner ? "Promotion Workflow Ready" : "Qualification Interview Is Completed"} done />
            <JourneyStep label={isOrgdhPartner ? "Partner Entrepreneur Approved" : "Business Approved for Up to $100,000"} done />
            <JourneyStep label="Campaign Activated & Invitation Link Available" done={approvedCampaignAndInvitationAvailable} active={!approvedCampaignAndInvitationAvailable} />
            <JourneyStep
              label={approvedBusinessIdeaDevelopmentApproved
                ? "Business Idea Development Approved"
                : approvedBusinessIdeaDevelopmentInProgress
                  ? "Business Idea Development in Progress"
                  : "Schedule Your Business Idea Development Meeting"}
              done={approvedBusinessIdeaDevelopmentApproved}
              active={!approvedBusinessIdeaDevelopmentApproved}
            />
            <JourneyStep label="Community Leadership Goal" done={hasReachedGoal} active={!hasReachedGoal} />
            <JourneyStep label="Funding Management" done={false} />
            <JourneyStep label="Business Opening" done={false} />
            <JourneyStep label="Business Operations" done={false} />
          </div>
        </section>

        <div className="grid gap-6 xl:grid-cols-3">
          <section className="rounded-2xl bg-white p-6 shadow xl:col-span-2">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-2xl font-bold text-slate-900">{isOrgdhPartner ? "Partner Support Goal" : "Community Leadership Goal"}</h2>
                <p className="mt-2 text-slate-600">{isOrgdhPartner ? "Build support for ORGDH Network's entrepreneur promotion and design services through weekly, monthly, or yearly participation." : "Build your community by reaching 20 Community Support Units."}</p>
              </div>
              <div className={`rounded-full px-4 py-2 text-sm font-bold ${hasReachedGoal ? "bg-green-100 text-green-700" : "bg-blue-100 text-blue-700"}`}>{hasReachedGoal ? "Community Leader" : "Campaign Ready"}</div>
            </div>
            <div className="mt-6">
              <div className="mb-2 flex justify-between text-sm font-bold text-slate-700"><span>{unitsSupported} / {unitsRequired} Community Support Units</span><span>{progress}%</span></div>
              <div className="h-4 rounded-full bg-slate-200"><div className="h-4 rounded-full bg-green-600" style={{ width: `${progress}%` }} /></div>
            </div>
          </section>
          <section className="rounded-2xl bg-white p-6 shadow">
            <h2 className="text-xl font-bold text-slate-900">Vision Score</h2>
            <div className="mt-5 text-center"><div className="text-5xl font-extrabold text-purple-700">{visionScore}%</div><p className="mt-2 font-bold text-slate-700">{visionScore >= 80 ? "Excellent" : visionScore >= 50 ? "Growing" : "Preparing Campaign"}</p></div>
          </section>
        </div>

        <section className="rounded-2xl bg-white p-6 shadow">
          <h2 className="mb-4 text-xl font-bold text-slate-900">{isOrgdhPartner ? "ORGDH Promotion & Support Center" : "Campaign Center"}</h2>
          <div className="rounded-xl bg-slate-50 p-4"><p className="text-sm font-bold text-slate-500">Your Support Link</p><p className="mt-2 break-all font-semibold text-blue-700">{campaignUrl ? <a href={campaignUrl} target="_blank" rel="noopener noreferrer" className="underline">{campaignUrl}</a> : "Your business support link is not available yet."}</p></div>
          <div className="mt-5 flex flex-wrap gap-3">
            {isOrgdhPartner && <Link href="/support/ORGDH-001" className="rounded-xl bg-green-700 px-5 py-3 font-bold text-white hover:bg-green-800">🤝 Support ORGDH Network</Link>}
            {isOrgdhPartner && <Link href="/services/orgdh-network" className="rounded-xl bg-amber-500 px-5 py-3 font-bold text-slate-950 hover:bg-amber-400">🎨 Request Promotion & Design Services</Link>}
            <Link href={`/campaign/${campaignSlug}`} className="rounded-xl bg-blue-700 px-5 py-3 font-bold text-white hover:bg-blue-800">🌐 View My Campaign</Link>
            <button type="button" disabled={!campaignUrl} onClick={copyCampaignLink} className="rounded-xl bg-green-700 px-5 py-3 font-bold text-white hover:bg-green-800">🔗 Copy Support Link</button>
            <button type="button" disabled={!campaignUrl} onClick={shareSupport} className="rounded-xl bg-purple-700 px-5 py-3 font-bold text-white hover:bg-purple-800">📤 Share My Vision</button>
            <Link href={`/entrepreneurs/supporters?applicationId=${encodeURIComponent(String(entrepreneur.id))}`} className="rounded-xl bg-slate-800 px-5 py-3 font-bold text-white hover:bg-slate-900">👥 Founding Supporters</Link>
          </div>
        </section>

        <section className="grid gap-4 md:grid-cols-4">
          <MetricCard label="Campaign Visitors" value={entrepreneur.campaign_visitors || 0} />
          <MetricCard label="Campaign Shares" value={entrepreneur.campaign_shares || 0} />
          <MetricCard label="Leadership Credit" value={entrepreneur.leadership_credit || 0} />
          <MetricCard label="Referred Units for Others" value={entrepreneur.referred_units_for_others || 0} />
        </section>

        <section className="rounded-2xl bg-white p-6 shadow">
          <h2 className="text-xl font-bold text-slate-900">My EPEW Team</h2>
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            <TeamCard title="EPEW Advisor" value={entrepreneur.assigned_coach_name || entrepreneur.coach_name || "Pending Assignment"} />
            <TeamCard title="Kleernest Financial Center" value="Financial Support" />
            <TeamCard title="ORGDH Promotion Center" value="Community Promotion" />
          </div>
        </section>
      </div>
    </main>
  );
}

function JourneyStep({ label, done, active = false }: { label: string; done: boolean; active?: boolean }) {
  return <div className={`rounded-xl border p-4 ${done ? "border-green-200 bg-green-50 text-green-700" : active ? "border-blue-200 bg-blue-50 text-blue-700" : "border-slate-200 bg-slate-50 text-slate-500"}`}><p className="font-bold">{done ? "✅" : active ? "🟢" : "⬜"} {label}</p></div>;
}

function MetricCard({ label, value }: { label: string; value: string | number }) {
  return <div className="rounded-2xl bg-white p-5 shadow"><p className="text-sm text-slate-500">{label}</p><h3 className="mt-2 text-3xl font-extrabold text-slate-900">{value}</h3></div>;
}

function TeamCard({ title, value }: { title: string; value: string }) {
  return <div className="rounded-xl bg-slate-50 p-4"><p className="text-sm text-slate-500">{title}</p><h3 className="mt-1 font-bold text-slate-900">{value}</h3></div>;
}
