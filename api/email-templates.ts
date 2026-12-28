import { z } from "zod";

export type Email = { subject: string; text: string; html: string };

// Use the same self-contained markup for SMTP and Resend. No remote fonts,
// image requests or tracking links. All essential styling is inline.
const table = 'role="presentation" border="0" cellpadding="0" cellspacing="0"';
const font = "font-family:Arial,Helvetica,sans-serif";
const bodyStyle = `${font};font-size:16px;line-height:25px;color:#484865`;
const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

function frame(input: {
  subject: string;
  text: string;
  preview: string;
  label: string;
  title: string;
  content: string;
  note: string;
}): Email {
  const { subject, text, preview, label, title, content, note } = input;
  // Fill the inbox snippet with neutral copy and spacing before the body.
  const html = `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<title>${subject}</title>
<style>
  @media only screen and (max-width:480px) {
    .outer { padding:16px 8px !important; }
    .inner { padding-left:20px !important;padding-right:20px !important; }
    .heading { font-size:26px !important;line-height:32px !important; }
    .digits { font-size:30px !important;letter-spacing:4px !important; }
    .action { width:100% !important; }
  }
</style></head>
<body style="margin:0;padding:0;background:#f4f5fb;${font}">
<div aria-hidden="true" style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">${preview}${"&zwnj;&nbsp;".repeat(90)}</div>
<table ${table} width="100%" bgcolor="#f4f5fb"><tr><td class="outer" align="center" style="padding:36px 12px">
<!--[if mso]><table role="presentation" width="552" align="center"><tr><td><![endif]-->
<table ${table} width="100%" bgcolor="#ffffff" style="max-width:552px;border:1px solid #e1e3f1;border-radius:20px;border-collapse:separate">
  <tr><td class="inner" style="padding:28px 28px 24px;border-bottom:1px solid #ececf5">
    <table ${table} width="100%"><tr>
      <td width="46" valign="middle">
        <table ${table} aria-hidden="true"><tr><td align="center" width="36" height="39" bgcolor="#6541e9" style="border-radius:9px 9px 21px 21px;color:white;${font};font-size:24px;font-weight:bold;line-height:39px">&#10003;</td></tr></table>
      </td>
      <td align="left" valign="middle" style="${font};font-weight:bold;color:#191936;white-space:nowrap">
        <div style="font-size:12px;line-height:15px;letter-spacing:.3px">InTalent</div>
        <div style="font-size:25px;line-height:26px;letter-spacing:-1px">Speak<span style="color:#6240e6">Up</span></div>
      </td>
      <td align="right" valign="middle" style="${font};font-size:12px;line-height:17px;font-weight:bold;letter-spacing:.6px;color:#635e80;text-transform:uppercase">${label}</td>
    </tr></table>
  </td></tr>
  <tr><td class="inner" align="left" style="padding:32px 28px 30px;${bodyStyle}">
    <h1 class="heading" style="margin:0 0 12px;${font};font-size:30px;line-height:37px;font-weight:bold;letter-spacing:-.8px;color:#191936">${title}</h1>
    ${content}
  </td></tr>
  <tr><td class="inner" align="left" bgcolor="#fafafe" style="padding:20px 28px;border-top:1px solid #ececf5;border-radius:0 0 20px 20px;${font};font-size:14px;line-height:22px;color:#575774">${note}</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
<p style="margin:20px 0 0;${font};font-size:12px;line-height:18px;color:#676781">InTalent Technologies &nbsp;&middot;&nbsp; SpeakUp</p>
</td></tr></table></body></html>`;
  return { subject, text, html };
}

function panel(content: string) {
  return `<table ${table} width="100%" style="table-layout:fixed">
    <tr><td height="22" style="height:22px;font-size:0;line-height:0">&nbsp;</td></tr>
    <tr><td align="center" bgcolor="#f3f0ff" style="border:1px solid #e2dbff;border-radius:14px;padding:20px 10px;${bodyStyle}">${content}</td></tr>
  </table>`;
}

type CodePurpose = "member" | "test-company" | "platform" | "setup";

export function codeEmail(
  code: string,
  purpose: CodePurpose,
  localSite?: string,
): Email {
  const digits = z
    .string()
    .regex(/^\d{8}$/)
    .parse(code);
  const setup = purpose === "setup";
  const subject = setup
    ? "SpeakUp test inbox verification"
    : purpose === "member"
      ? "SpeakUp sign-in code"
      : "SpeakUp test sign-in code";
  const instruction = {
    member: localSite
      ? `Enter this code to sign in to ${localSite}.`
      : "Enter this code on the SpeakUp sign-in page.",
    "test-company":
      "Enter this code to sign in to your test company workspace.",
    platform: "Enter this code to sign in to InTalent operations.",
    setup:
      "Enter this code in the SpeakUp setup window to verify your test inbox.",
  }[purpose];
  const safety = "Never share this code.";
  const ignore = "If you didn’t request it, you can ignore this email.";
  return frame({
    subject,
    text: `${instruction}\n\n${digits}\n\nThis code expires in 10 minutes and works once.\n\n${safety} ${ignore}`,
    preview: "Your one-time code expires in 10 minutes. Keep it private.",
    label: setup ? "Setup" : purpose === "platform" ? "Operations" : "Sign in",
    title: setup ? "Verify your test inbox" : "Your sign-in code",
    content: `<p style="margin:0;overflow-wrap:anywhere">${escapeHtml(instruction)}</p>
      ${panel(`<div class="digits" dir="ltr" style="${font};font-size:36px;font-weight:bold;line-height:46px;letter-spacing:6px;color:#5131cf;white-space:nowrap">${digits}</div>
        <div style="margin-top:6px;${font};font-size:14px;line-height:21px;color:#514a79">Valid once &nbsp;&middot;&nbsp; Expires in <strong>10 minutes</strong></div>`)}`,
    note: `<strong style="color:#302d51">${safety}</strong> ${ignore}`,
  });
}

// Only link to the configured company entry point, with no query string,
// workspace identifier, code or access token.
function companyButton(url: string, label: string) {
  const href = z
    .string()
    .regex(/^https:\/\/[a-z0-9][a-z0-9.-]*\.[a-z]+\/speakup-test\/company$/)
    .parse(url);
  return `<table ${table} class="action">
    <tr><td height="22" style="height:22px;font-size:0;line-height:0">&nbsp;</td></tr>
    <tr><td align="center" bgcolor="#5e39dc" style="border-radius:10px;mso-padding-alt:15px 24px">
      <a href="${href}" style="display:block;padding:15px 24px;${font};font-size:16px;line-height:20px;font-weight:bold;color:#ffffff;text-decoration:none">${label} &nbsp;&#8594;</a>
    </td></tr>
  </table>`;
}

export function invitationEmail(site: string, url: string): Email {
  const intro = "You’ve been invited to a SpeakUp test workspace.";
  const steps =
    "Enter this site address and the email address where you received this invitation.";
  const next = "then enter the code we send you.";
  const note =
    "If you weren’t expecting this invitation, you can ignore it. Never share your sign-in code.";
  return frame({
    subject: "SpeakUp team invitation",
    text: `${intro}\n\nCompany site address: ${site}\nOpen ${url}\n\n${steps} Select Request code, ${next}\n\n${note}`,
    preview:
      "Your team invitation includes the company site address and steps to sign in.",
    label: "Invitation",
    title: "Join your team on SpeakUp",
    content: `<p style="margin:0">${intro}</p>
      ${panel(`<div style="font-size:14px;color:#514a79">Company site address</div>
        <div style="margin-top:4px;font-size:20px;line-height:27px;color:#5131cf;font-weight:bold;word-break:break-all;overflow-wrap:anywhere">${escapeHtml(site)}</div>`)}
      <p style="margin:20px 0 0">${steps} Select <strong>Request code</strong>, ${next}</p>
      ${companyButton(url, "Open company sign-in")}`,
    note,
  });
}

// No case fields, event kind or recipient information are accepted here.
export function updateEmail(
  destination: "test" | "workspace",
  url?: string,
): Email {
  const test = destination === "test";
  const intro = test
    ? "Sign in to the test workspace to review activity."
    : "Sign in to your workspace to review activity.";
  const note =
    "For your privacy, activity details are only available after you sign in.";
  return frame({
    subject: test ? "SpeakUp test workspace update" : "Workspace update",
    text: url ? `${intro}\n\n${url}\n\n${note}` : intro,
    preview: intro,
    label: "Activity",
    title: "New workspace activity",
    content: `<p style="margin:0">${intro}</p>${url ? companyButton(url, "Open workspace") : ""}`,
    note,
  });
}
