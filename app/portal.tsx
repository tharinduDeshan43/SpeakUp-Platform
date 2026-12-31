"use client";
import { FileList, FilePicker, Upload, sendFiles } from "./attachments";
import { LiveChat } from "./chat";
import { Questionnaire } from "./questionnaire";
import { AccessLayout } from "./art";
import { useEffect, useState } from "react";
import { Questions } from "./form-fields";
import { selectedAnswers } from "../shared/form";
import {
  LockKeyhole,
  ShieldCheck,
  ArrowRight,
  MessageCircle,
  CalendarDays,
} from "lucide-react";
import {
  api,
  previewRoot,
  here,
  fd,
  Field,
  Check,
  keygen,
  Submit,
  useData,
  useJob,
} from "./ui";
const translations: Record<string, string> = {
  en: "English|Submit a report|Follow up on a report|Request a confidential meeting|Category|Reporting mode|What happened?|Review|Send report|Reference|Access key|Open mailbox|Back|Anonymous|Confidential|Identified",
  ar: "العربية|تقديم بلاغ|متابعة بلاغ|طلب اجتماع سري|الفئة|طريقة الإبلاغ|ماذا حدث؟|مراجعة|إرسال البلاغ|الرقم المرجعي|مفتاح الوصول|فتح صندوق البريد|رجوع|مجهول|سري|معرّف",
  si: "සිංහල|වාර්තාවක් ඉදිරිපත් කරන්න|වාර්තාවක් පිළිබඳ විමසන්න|රහස්‍ය හමුවක් ඉල්ලන්න|කාණ්ඩය|වාර්තා කිරීමේ ක්‍රමය|සිදු වූයේ කුමක්ද?|සමාලෝචනය|යවන්න|යොමු අංකය|ප්‍රවේශ යතුර|තැපැල් පෙට්ටිය විවෘත කරන්න|ආපසු|නිර්නාමික|රහස්‍ය|නම් සහිත",
  ta: "தமிழ்|புகார் அளிக்கவும்|புகாரைப் பின்தொடரவும்|ரகசிய சந்திப்பைக் கோரவும்|வகை|புகார் முறை|என்ன நடந்தது?|சரிபார்க்கவும்|அனுப்பவும்|குறிப்பு எண்|அணுகல் சாவி|அஞ்சல் பெட்டியைத் திறக்கவும்|பின்செல்|அநாமதேய|ரகசியம்|பெயருடன்",
  de: "Deutsch|Meldung abgeben|Meldung verfolgen|Vertrauliches Gespräch anfragen|Kategorie|Meldeart|Was ist passiert?|Prüfen|Meldung senden|Referenz|Zugangsschlüssel|Postfach öffnen|Zurück|Anonym|Vertraulich|Namentlich",
  fr: "Français|Faire un signalement|Suivre un signalement|Demander un entretien confidentiel|Catégorie|Mode|Que s’est-il passé ?|Vérifier|Envoyer|Référence|Clé d’accès|Ouvrir la messagerie|Retour|Anonyme|Confidentiel|Identifié",
  es: "Español|Enviar una denuncia|Consultar una denuncia|Solicitar una reunión confidencial|Categoría|Modo|¿Qué ocurrió?|Revisar|Enviar|Referencia|Clave de acceso|Abrir buzón|Volver|Anónimo|Confidencial|Identificado",
  nl: "Nederlands|Melding doen|Melding volgen|Vertrouwelijk gesprek aanvragen|Categorie|Methode|Wat is er gebeurd?|Controleren|Versturen|Referentie|Toegangssleutel|Postvak openen|Terug|Anoniem|Vertrouwelijk|Op naam",
  it: "Italiano|Invia una segnalazione|Segui una segnalazione|Richiedi un incontro riservato|Categoria|Modalità|Cosa è successo?|Verifica|Invia|Riferimento|Chiave di accesso|Apri la casella|Indietro|Anonimo|Riservato|Identificato",
  pt: "Português|Fazer denúncia|Acompanhar denúncia|Pedir reunião confidencial|Categoria|Modo|O que aconteceu?|Rever|Enviar|Referência|Chave de acesso|Abrir caixa|Voltar|Anónimo|Confidencial|Identificado",
  pl: "Polski|Prześlij zgłoszenie|Sprawdź zgłoszenie|Poproś o poufne spotkanie|Kategoria|Tryb|Co się stało?|Sprawdź|Wyślij|Numer|Klucz dostępu|Otwórz skrzynkę|Wstecz|Anonimowo|Poufnie|Imiennie",
};
export const languages = Object.entries(translations).map(([id, s]) => ({
  id,
  name: s.split("|")[0],
}));
export function Portal({ path }: { path: string[] }) {
  if (!path.length)
    return (
      <AccessLayout
        kind="report"
        home={previewRoot ? previewRoot + "/" : here("/")}
      >
        <form
          className="card stack"
          onSubmit={(e) => {
            const { company, form } = fd(e);
            const key = /^[a-z0-9][a-z0-9-]{1,57}[a-z0-9]$/;
            if (!key.test(company) || (form && !key.test(form))) return;
            window.location.assign(
              here("/" + company + (form ? "/form/" + form : "")),
            );
          }}
        >
          <h1>Report a concern</h1>
          <p>
            Use the link or QR code your company provided, or enter its
            reporting address below. You don’t need a staff account.
          </p>
          <Field
            name="company"
            label="Company site address"
            pattern="[a-z0-9][a-z0-9\-]{1,57}[a-z0-9]"
            placeholder="your-company"
            autoCapitalize="none"
            autoComplete="off"
          />
          <Field
            name="form"
            label="Form address (optional)"
            optional
            pattern="[a-z0-9][a-z0-9\-]{1,57}[a-z0-9]"
            placeholder="Leave blank for the main form"
            autoCapitalize="none"
            autoComplete="off"
          />
          <small>
            Use lowercase letters, numbers and hyphens. For a follow-up, open
            the same form you used to submit the report.
          </small>
          <div>
            <button type="submit">
              Open reporting form <ArrowRight size={17} />
            </button>
          </div>
        </form>
      </AccessLayout>
    );
  const [slug, action, id] = path;
  if (slug && action === "form" && id && path.length === 3)
    return <Site slug={slug} form={id} />;
  if (!slug || (action && (action !== "feedback" || !id || path.length !== 3)))
    return (
      <main className="narrow card">
        <h1>Reporting website unavailable</h1>
        <p>Check the address or scan the company poster again.</p>
      </main>
    );
  return id ? <Questionnaire slug={slug} id={id} /> : <Site slug={slug} />;
}
function Site({ slug, form = "" }: { slug: string; form?: string }) {
  const { data, state } = useData("site", { slug, form });
  const [lang, setLang] = useState(""),
    [page, go] = useState("home"),
    [mode, choose] = useState("Anonymous"),
    [category, selectCategory] = useState(""),
    [body, setBody] = useState<any>({}),
    [credentials, save] = useState<any>({}),
    [box, setBox] = useState<any>(),
    [chatOpen, showChat] = useState(false),
    [files, setFiles] = useState<File[]>([]),
    [status, progress] = useState(""),
    [problems, fail] = useState<string[]>([]);
  const j = useJob();
  const chatSend = useJob();
  const c = data?.config,
    l = lang || c?.languages[0] || "en",
    t = translations[l].split("|");
  useEffect(() => {
    document.documentElement.lang = l;
    document.documentElement.dir = l === "ar" ? "rtl" : "ltr";
  }, [l]);
  useEffect(() => {
    const clear = () => {
      save({});
      setBody({});
      setBox(null);
      showChat(false);
      go("home");
    };
    const timer = setTimeout(clear, 15 * 60000);
    window.addEventListener("pagehide", clear);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pagehide", clear);
    };
  }, [page, box]);
  if (!data)
    return (
      <main className="narrow card">
        <h1>Reporting website</h1>
        {state}
      </main>
    );
  const mail = async (payload: any) =>
    api("mail", { slug, ...credentials, ...payload, form });
  const close = () => {
    window.location.replace(here("/" + slug + (form ? "/form/" + form : "")));
  };
  const follow = () =>
    j.run(async () => {
      setBox(await mail({}));
      go("box");
    });
  return (
    <main
      className="narrow portal stack"
      style={{ "--brand": c.color } as React.CSSProperties}
    >
      <div className="spread row">
        <strong>{data.name}</strong>
        <select
          aria-label="Language"
          style={{ width: "auto" }}
          value={l}
          onChange={(e) => setLang(e.target.value)}
        >
          {languages
            .filter((x) => c.languages.includes(x.id))
            .map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
        </select>
      </div>
      <section className="card">
        {page === "home" ? (
          <>
            {c.logo ? (
              <img className="logoimg" alt="" src={c.logo} />
            ) : (
              <span className="portal-mark">
                <ShieldCheck color={c.color} size={32} />
              </span>
            )}
            <h1>{c.welcome}</h1>
            <p className="notice">{c.instructions}</p>
            <div className="hero-actions">
              {[ArrowRight, MessageCircle, CalendarDays].map((Icon, i) => (
                <button
                  key={i}
                  className={i ? "outline" : ""}
                  onClick={() => {
                    setBody({ meeting: i === 2 });
                    selectCategory(c.categories[0]);
                    choose("Anonymous");
                    go(i === 1 ? "follow" : "report");
                  }}
                >
                  <Icon size={18} />
                  {t[i + 1]}
                </button>
              ))}
            </div>
            <p>
              Anonymous reports need no name or email. Details, file metadata,
              work devices and networks can reveal identity. Use a safe device.
              This channel is not monitored for emergencies. Contact local
              emergency services for immediate danger.
            </p>
            {["privacy", "policy", "external"].map((k, i) => (
              <details key={k}>
                <summary>
                  {
                    [
                      "Privacy notice",
                      "Reporting policy",
                      "External reporting",
                    ][i]
                  }
                </summary>
                <p className="notice">{c[k]}</p>
              </details>
            ))}
          </>
        ) : page === "report" ? (
          <form
            onSubmit={(e) => {
              const d = fd(e);
              setBody({
                ...d,
                answers: selectedAnswers(d),
                version: data.version,
                mode,
                independent: !!d.independent,
                third: !!d.third,
                meeting: !!d.meeting,
                secret: body.secret || keygen(),
              });
              go("review");
            }}
          >
            <h1>{body.meeting ? t[3] : t[1]}</h1>
            <Field
              name="category"
              label={t[4]}
              options={c.categories}
              value={category}
              onChange={(e: any) => selectCategory(e.target.value)}
            />
            <Field
              label={t[5]}
              name="mode"
              options={["Anonymous", "Confidential", "Identified"].map(
                (id, i) => ({ id, name: t[13 + i] }),
              )}
              value={mode}
              onChange={(e: any) => choose(e.target.value)}
            />
            {mode !== "Anonymous" && (
              <>
                <p>
                  Only handlers with explicit identity access can open this
                  field in either named mode.
                </p>
                <Field
                  label="Name and safe contact instructions"
                  name="identity"
                  maxLength={500}
                  defaultValue={body.identity}
                />
              </>
            )}
            <Field
              label={t[6]}
              name="description"
              area
              maxLength={20000}
              defaultValue={body.description}
            />
            <Field
              label="People involved · Include full names or work emails for conflict checks"
              optional
              name="involved"
              defaultValue={body.involved}
              maxLength={1000}
            />
            <Field
              label={c.question || "Other information (optional)"}
              optional
              area
              name="extra"
              defaultValue={body.extra}
              maxLength={2000}
            />
            <Questions
              category={category}
              fields={c.fields}
              anonymous={mode === "Anonymous"}
              answers={body.answers}
            />
            <Check name="independent" defaultChecked={body.independent}>
              Send directly to independent reviewers if a usual recipient may be
              involved
            </Check>
            <Check name="third" defaultChecked={body.third}>
              I am reporting on behalf of someone else
            </Check>
            <Check name="meeting" defaultChecked={body.meeting}>
              Request a confidential meeting through my mailbox
            </Check>
            <Submit busy={j.busy}>{t[7]}</Submit>
          </form>
        ) : page === "review" ? (
          <>
            <h1>{t[7]}</h1>
            <h3>
              {body.category} · {body.mode}
            </h3>
            {[body.description, body.involved, body.extra, body.identity]
              .filter(Boolean)
              .map((x, i) => (
                <p className="notice" key={i}>
                  {x}
                </p>
              ))}
            <p>
              {[
                body.independent && "Independent review",
                body.meeting && "Meeting requested",
                body.third && "Third-party report",
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            {Object.entries(body.answers).map(([name, v]) => (
              <p key={name} className="notice">
                <strong>{c.fields[Number(name.slice(1))].label}</strong> ·{" "}
                {String(v)}
              </p>
            ))}
            <div className="note">
              {/(@|\d[\d\s-]{6,})/.test(
                [
                  body.description,
                  body.extra,
                  ...Object.values(body.answers),
                ].join(" "),
              )
                ? "Possible contact details detected. "
                : ""}
              Review dates, names and details that might identify you.
            </div>
            {data.enabled && (
              <div className="asset-pick">
                <h2>
                  Supporting files <small>Optional</small>
                </h2>
                <p>
                  Your report is saved first. You can also attach files later in
                  your mailbox.
                </p>
                <FilePicker
                  files={files}
                  setFiles={setFiles}
                  disabled={j.busy}
                  ready={data.scannerReady !== false}
                />
              </div>
            )}
            <div className="flow">
              <button
                disabled={j.busy}
                className="outline"
                onClick={() => go("report")}
              >
                {t[12]}
              </button>
              <button
                disabled={j.busy}
                onClick={() =>
                  j.run(async () => {
                    const r = await api("report", {
                      ...body,
                      slug,
                      form,
                    }).catch(async (err) => {
                      if (err.status) throw err;
                      // A response can be lost after commit. Reuse the exact same key.
                      return api("report", { ...body, slug, form });
                    });
                    save({ ref: r.ref, secret: body.secret });
                    setBody({});
                    go("receipt");
                    if (files.length) {
                      const result = await sendFiles(
                        files,
                        (base64) =>
                          mail({
                            ref: r.ref,
                            secret: body.secret,
                            action: "upload",
                            base64,
                          }),
                        progress,
                      );
                      progress(result.summary);
                      fail(result.problems);
                      setFiles(result.failed);
                    }
                  })
                }
              >
                {t[8]}
              </button>
            </div>
          </>
        ) : page === "receipt" ? (
          <>
            <h1>Report received</h1>
            <p>
              Keep both values privately. We cannot recover a lost access key.
              Return to this site and select “{t[2]}” to read replies.
            </p>
            <small>{t[9]}</small>
            <strong dir="ltr">{credentials.ref}</strong>
            <small>{t[10]}</small>
            <strong dir="ltr">{credentials.secret}</strong>
            <div aria-live="polite">
              {status && <p className={j.busy ? "" : "success"}>{status}</p>}
              {problems.length > 0 && (
                <div role="alert" className="error">
                  <b>
                    Your report was saved. Check these files in your mailbox.
                  </b>
                  {problems.map((p, i) => (
                    <p key={i}>{p}</p>
                  ))}
                </div>
              )}
            </div>
            <button disabled={j.busy} onClick={follow}>
              {t[11]}
            </button>
          </>
        ) : page === "follow" ? (
          <form
            onSubmit={(e) => {
              const d = fd(e);
              j.run(async () => {
                setBox(await mail(d));
                save(d);
                go("box");
              });
            }}
          >
            <h1>{t[2]}</h1>
            <Field label={t[9]} name="ref" dir="ltr" autoComplete="off" />
            <Field
              label={t[10]}
              name="secret"
              type="password"
              dir="ltr"
              autoComplete="off"
            />
            <p>Lost anonymous credentials cannot be recovered.</p>
            <Submit busy={j.busy}>{t[11]}</Submit>
          </form>
        ) : (
          <>
            <div className="spread row">
              <h2>{box.ref}</h2>
              <button className="outline" onClick={follow}>
                Refresh
              </button>
            </div>
            <strong>
              {box.category} · {box.stage}
            </strong>
            <LiveChat
              active={chatOpen}
              select={showChat}
              snapshot={box}
              mailbox={{ slug, form, secret: credentials.secret }}
              onLost={close}
            >
              <form
                className="chat-compose"
                onSubmit={(e) => {
                  const d = fd(e),
                    f = e.currentTarget;
                  chatSend.run(async () => {
                    setBox(await mail(d));
                    f.reset();
                  }, "Message sent.");
                }}
              >
                <Field
                  label="Message type"
                  name="action"
                  disabled={chatSend.busy}
                  options={[
                    "Reply",
                    "Meeting request",
                    "Additional concern",
                    "Retaliation",
                  ]}
                />
                <Field
                  name="text"
                  label="Your message"
                  area
                  rows={2}
                  disabled={chatSend.busy}
                  placeholder="Write to the case team…"
                  maxLength={10000}
                />
                <Submit busy={chatSend.busy || j.busy}>Send message</Submit>
                {chatSend.feedback}
              </form>
            </LiveChat>
            <div className="case-overview" id="case-overview" hidden={chatOpen}>
              <p className="notice">{box.description}</p>
              {(data.enabled || box.files?.length > 0) && (
                <section className="asset-pick">
                  <h2>Your files</h2>
                  <FileList files={box.files || []} />
                  {data.enabled && (
                    <Upload
                      ready={data.scannerReady !== false}
                      send={(base64) => mail({ action: "upload", base64 })}
                      onStored={async () => setBox(await mail({}))}
                      initial={files}
                    />
                  )}
                </section>
              )}
              {!box.optedOut && (
                <button
                  className="outline"
                  onClick={() =>
                    confirm("Stop scheduled mailbox check-ins?") &&
                    j.run(async () => setBox(await mail({ action: "optout" })))
                  }
                >
                  Opt out of check-ins
                </button>
              )}
            </div>
          </>
        )}
        {!chatOpen && j.feedback}
        {page !== "home" && (
          <button
            className="outline"
            disabled={j.busy}
            onClick={() => {
              if (
                !["report", "review", "receipt"].includes(page) ||
                confirm("Leave this screen? Save any access details first.")
              )
                close();
            }}
          >
            Close and return
          </button>
        )}
      </section>
      {c.brand && (
        <small className="row center">
          <LockKeyhole size={14} /> Powered by SpeakUp
        </small>
      )}
    </main>
  );
}
