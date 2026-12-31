import { subscriptionsEnabled } from "../shared/features";
export const pages: Record<string, string[]> = {
  about: [
    "About SpeakUp",
    "SpeakUp gives organisations a confidential way to receive reports and follow up without a shared inbox.",
    "Our focus is simple reporting for employees and accountable follow-up for the people entrusted with a case.",
  ],
  product: [
    "Product overview",
    "One place to receive concerns, assign investigators and record decisions.",
    "Give employees an independent link. Each report opens its own mailbox, so investigators can ask questions without requesting an email address.",
  ],
  features: [
    "Features",
    "Configure a branded portal, choose escalation routes and publish a QR code.",
    "Track internal deadlines, record interviews and corrective actions, and export an authorised case history.",
  ],
  whistleblowing: [
    "Whistleblowing",
    "A private channel for serious concerns.",
    "Reporters choose how much identity information to share and keep a reference and key for future conversations.",
  ],
  "live-chat": [
    "Live chat",
    "Reporters can chat with the case team and stay anonymous.",
    "After submitting a report, use your reference and access key to open your mailbox. Select Live chat to ask a question or reply. New messages appear automatically while the conversation is open.",
    "Only you and the authorised case team can read this conversation. Reviewers keep their internal notes separate.",
  ],
  grievances: [
    "Employee grievances",
    "Keep workplace concerns distinct from other reporting categories.",
    "Add categories for workplace issues, explain the process in your policy and route sensitive matters to independent officers.",
  ],
  investigations: [
    "Investigations",
    "From initial review to a documented decision.",
    "Set tasks and due dates, separate investigator notes from messages, and require another officer to review findings.",
  ],
  surveys: [
    "Employee surveys",
    "Ask employees how work feels.",
    "Publish a shared questionnaire. Ratings are released after closure only when the minimum group size has been met.",
  ],
  exit: [
    "Exit feedback",
    "Learn from departing colleagues.",
    "Run an anonymous exit campaign across a group of leavers. Individual scores stay out of management reports.",
  ],
  compliance: [
    "Ethics & compliance",
    "Maintain policies, assignments and separate disclosure records.",
    "Document internal time targets and approval decisions. Have counsel review your rules and notices before use.",
  ],
  industries: [
    "Industries",
    "From shop floors to distributed teams.",
    "A poster can reach colleagues without company email. An intranet link gives office employees the same independent channel.",
  ],
  size: [
    "Company size",
    "Set up reporting for your workforce.",
    "Include everyone covered by your channel. Use a separate independent recipient even on small teams.",
  ],
  countries: [
    "Regional setup",
    "Review local obligations before launching.",
    "Use the regional guides to prepare questions for counsel. No statutory workflow is enabled by default.",
  ],
  eu: [
    "European Union",
    "Check national implementation, scope and exemptions with local counsel.",
    "Review acknowledgement, feedback, external channels and retention separately for each legal entity.",
  ],
  uae: [
    "United Arab Emirates",
    "Identify the entity, location and regulator first.",
    "Evaluate ADGM and DIFC arrangements separately. Have counsel review confidentiality and escalation procedures.",
  ],
  "sri-lanka": [
    "Sri Lanka",
    "Confirm listing status and applicable data protection arrangements.",
    "Arrange a local review of English, Sinhala and Tamil notices before publishing.",
  ],
  singapore: [
    "Singapore",
    "Check applicable listing and workplace rules.",
    "Ask counsel to verify effective dates, grievance routes and any sector-specific duties.",
  ],
  ...(subscriptionsEnabled
    ? {
        pricing: [
          "Pricing",
          "Monthly plans in USD, based on the number of employees.",
          "Trial workspaces are for synthetic evaluation. No payment is collected.",
        ],
      }
    : {}),
  security: [
    "Security & trust",
    "Access to cases is separate from company administration.",
    "Reporter identities are encrypted separately. The service can decrypt content for authorised use. This evaluation build is awaiting independent security review.",
  ],
  partners: [
    "Partner programme",
    "Interested in helping organisations set up confidential channels?",
    "Register your interest in partnering with SpeakUp. A commercial role does not grant access to client cases.",
  ],
  partner: [
    "Become a partner",
    "Tell us about your practice and the regions you serve.",
  ],
  resources: [
    "Resources",
    "Before opening a channel, identify an intake officer and an independent alternative.",
    "Test a fictional conflict, check who received it and verify that mailbox replies do not reveal private notes.",
  ],
  blog: [
    "How to test a reporting channel",
    "Use a fictional scenario that names your usual intake officer.",
    "Submit the concern anonymously. Have the independent officer acknowledge it and ask a follow-up question. Check that your regular intake officer sees no case or notification. Save the test result for the next policy review.",
  ],
  faq: [
    "Frequently asked questions",
    "Do I need a staff account to report? No. Open the link your organisation provided.",
    "Can a lost anonymous access key be recovered? No. Save it privately and keep it separate from work devices.",
  ],
  demo: [
    "Book a demo",
    "Request a demonstration. Include your preferred time and time zone. A meeting requires separate confirmation.",
  ],
  contact: [
    "Contact us",
    "For general enquiries only. Report concerns through your organisation’s private channel.",
  ],
  privacy: [
    "Privacy notice",
    "This local evaluation stores the details you enter in a project database. Use this environment only for evaluation.",
    "Reporting sites have their own notices. A managed device, network, written details or file metadata may identify a reporter.",
  ],
  terms: [
    "Evaluation terms",
    "Use this build for authorised testing with synthetic data only.",
    "Do not submit actual allegations, personal data or emergency requests. Commercial terms require separate agreement.",
  ],
  data: [
    "Data processing",
    "Reporting information and survey scores are stored separately.",
    "Review hosting, retention, subprocessor arrangements, rights requests and deletion obligations with counsel before deployment.",
  ],
  status: ["System status", "Live connection check for this installation."],
  help: [
    "Help centre",
    "For reports, use the link or QR code provided by your organisation. Save the reference and key after submitting.",
    "For account help, send a support request without confidential case details.",
  ],
};
