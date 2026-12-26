"use client";
import { inputKinds, type Question } from "../shared/form";
import { Field, Check } from "./ui";

export function Builder({
  fields = [],
  categories,
  update,
}: {
  fields?: Question[];
  categories: string[];
  update: (fields: Question[]) => void;
}) {
  const change = (index: number, patch: Partial<Question>) =>
    update(fields.map((q, i) => (i === index ? { ...q, ...patch } : q)));
  return (
    <div className="stack">
      <h3>Company questions</h3>
      <p>
        Ask about the incident only. Answers go to case handlers. Avoid names
        and contact details. All extra questions are optional for anonymous
        reporters.
      </p>
      {fields.map((q, i) => (
        <section key={i} className="note stack">
          <strong>Question {i + 1}</strong>
          <Field
            label="Question label"
            maxLength={160}
            value={q.label}
            onChange={(e: any) => change(i, { label: e.target.value })}
          />
          <div className="pair">
            <Field
              label="Answer type"
              value={q.kind}
              options={inputKinds}
              onChange={(e: any) =>
                change(i, { kind: e.target.value, options: [] })
              }
            />
            <Field
              label="Show for"
              optional
              value={q.category}
              options={[{ id: "", name: "All categories" }, ...categories]}
              onChange={(e: any) => change(i, { category: e.target.value })}
            />
          </div>
          {q.kind === "Dropdown" && (
            <Field
              area
              label="Choices · 2 to 25, one per line"
              value={q.options.join("\n")}
              onChange={(e: any) =>
                change(i, { options: e.target.value.split("\n") })
              }
            />
          )}
          <Check
            checked={q.required}
            onChange={() => change(i, { required: !q.required })}
          >
            Require an answer for named reports
          </Check>
          <button
            className="danger"
            type="button"
            onClick={() =>
              confirm("Remove this question from the draft?") &&
              update(fields.filter((_, n) => n !== i))
            }
          >
            Remove question
          </button>
        </section>
      ))}
      {fields.length < 15 && (
        <button
          type="button"
          className="outline"
          onClick={() =>
            update([
              ...fields,
              {
                label: "",
                kind: "Text",
                category: "",
                required: false,
                options: [],
              },
            ])
          }
        >
          Add question
        </button>
      )}
    </div>
  );
}
export function Questions({
  fields = [],
  category,
  anonymous = true,
  answers = {},
}: {
  fields?: Question[];
  category: string;
  anonymous?: boolean;
  answers?: Record<string, string>;
}) {
  return (
    <>
      {fields.map((q, i) => {
        if (q.category && q.category !== category) return null;
        const name = "q" + i;
        const required = !anonymous && q.required;
        const label = q.label + (required ? "" : " (optional)");
        if (q.kind === "Checkbox")
          return (
            <Check
              key={name}
              name={name}
              value="Yes"
              required={required}
              defaultChecked={!!answers[name]}
            >
              {label}
            </Check>
          );
        return (
          <Field
            key={name}
            name={name}
            label={label}
            optional={!required}
            defaultValue={answers[name] ?? ""}
            maxLength={1000}
            type={q.kind === "Date" ? "date" : "text"}
            options={
              q.kind === "Dropdown"
                ? [{ id: "", name: "Choose an answer" }, ...q.options]
                : undefined
            }
          />
        );
      })}
    </>
  );
}
