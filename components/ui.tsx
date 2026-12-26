"use client";

import { useRouter } from "next/navigation";
import type { ComponentProps, ReactNode } from "react";
import type { Option } from "@/lib/types";

export const Card = ({ children, className = "" }: { children: ReactNode; className?: string }) => (
  <section className={`card ${className}`}>{children}</section>
);

export const Heading = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div className="titlebar">
    <h2>{title}</h2>
    {children}
  </div>
);

export const Actions = ({ children }: { children: ReactNode }) => (
  <div className="actions">{children}</div>
);

export const Stat = ({ label, value, note }: { label: string; value: ReactNode; note: string }) => (
  <section className="card stat">
    <span className="label">{label}</span>
    <strong>{value}</strong>
    <small>{note}</small>
  </section>
);

export const Badge = ({ children, tone = "" }: { children: ReactNode; tone?: string }) => (
  <span className={`badge ${tone}`}>{children}</span>
);

export const ColourBadge = ({ colour }: { colour: string }) => (
  <Badge tone={colour.toLowerCase()}>{colour}</Badge>
);

export const Metric = ({ label, value }: { label: ReactNode; value: ReactNode }) => (
  <div className="metricline">
    <span>{label}</span>
    <strong>{value}</strong>
  </div>
);

export const Muted = ({ children }: { children: ReactNode }) => (
  <div className="muted">{children}</div>
);

export const Num = ({ children }: { children: ReactNode }) => <td className="num">{children}</td>;

export const Button = ({ className = "ghost compact", ...props }: ComponentProps<"button">) => (
  <button type="button" className={className} {...props} />
);

export function LinkButton({ href, ...props }: { href: string } & ComponentProps<"button">) {
  const router = useRouter();
  return <Button onClick={() => router.push(href)} {...props} />;
}

export function Table({ headers, children }: { headers: string[]; children: ReactNode[] }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {headers.map((h, i) => (
              <th key={i}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
      {!children.length && <div className="empty">No records</div>}
    </div>
  );
}

export const Options = ({ options }: { options: Option[] }) =>
  options.map(([value, label]) => (
    <option key={value} value={value}>
      {label}
    </option>
  ));

type FieldProps = { label: string; id: string; value: string; onChange: (value: string) => void };

export function Field({
  label,
  id,
  value,
  onChange,
  type = "number",
  ...props
}: FieldProps & Omit<ComponentProps<"input">, keyof FieldProps>) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        name={id}
        type={type}
        step={type === "number" ? "any" : undefined}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        {...props}
      />
    </div>
  );
}

export function Select({ label, id, value, onChange, options }: FieldProps & { options: Option[] }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} name={id} value={value} onChange={(e) => onChange(e.target.value)}>
        <Options options={options} />
      </select>
    </div>
  );
}
