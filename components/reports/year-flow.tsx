import { type CSSProperties, useState } from "react";
import type { Flow } from "@/lib/lunchmoney/year-review";
import { Button } from "@/components/ui/button";

const sum = (rows: Flow[]) => rows.reduce((s, r) => s + r.amount, 0);

export function YearFlow({
  left,
  right,
  invested,
  money,
}: {
  left: Flow[];
  right: Flow[];
  invested: number;
  money: (n: number) => string;
}) {
  const [expanded, setExpanded] = useState(false);
  const cash = sum(left);
  const total = cash + invested;
  const long = Math.max(left.length, right.length) > 8;
  const limit = (rows: Flow[]) =>
    expanded || rows.length <= 8
      ? rows
      : [
          ...rows.slice(0, 7),
          {
            name: `Other (${rows.length - 7})`,
            amount: sum(rows.slice(7)),
            color: "#9297ad",
          },
        ];
  const inputs = limit(left),
    outputs = limit(right);
  const height = 220 + Math.max(inputs.length, outputs.length) * 50;
  const scale = 220 / total;
  const pay = invested * scale;
  const offset = invested ? pay + 52 : 0;
  const cashHeight = height - pay;
  function side(rows: Flow[], incoming: boolean) {
    const gap = (cashHeight - sum(rows) * scale) / rows.length;
    let center = (cashHeight - sum(rows) * scale) / 2,
      edge = 0;
    return (
      <div
        className="relative h-(--flow-height) min-w-0 flex-1"
        style={{ "--flow-height": cashHeight + "px" } as CSSProperties}
      >
        {rows.map(({ name, color, amount }, i) => {
          const h = amount * scale;
          const y = edge + gap / 2;
          const path = `M0 ${y} C48 ${y} 52 ${center} 100 ${center} v${h} C52 ${center + h} 48 ${y + h} 0 ${y + h}Z`;
          edge += gap + h;
          center += h;
          return (
            <div key={i} className="group">
              <svg
                aria-hidden
                viewBox={`0 0 100 ${cashHeight}`}
                preserveAspectRatio="none"
                className={`pointer-events-none absolute inset-y-0 h-full w-1/3 @2xl/main:w-7/12 ${incoming ? "right-0" : "left-0 -scale-x-100"}`}
              >
                <path
                  d={path}
                  fill={color}
                  className="pointer-events-auto opacity-35 transition-opacity duration-150 group-hover:opacity-80"
                >
                  <title>
                    {name} · {money(amount)}
                  </title>
                </path>
                <rect y={y} width="4" height={Math.max(1, h)} fill={color} />
              </svg>
              <div
                title={name + " · " + money(amount)}
                style={{ "--node": y + h / 2 + "px" } as CSSProperties}
                className={`absolute top-(--node) w-2/3 -translate-y-1/2 text-xs @2xl/main:w-5/12 @2xl/main:text-sm ${incoming ? "left-0 pr-2 text-right" : "right-0 pl-2"}`}
              >
                <div className="truncate">{name}</div>
                <strong className="tabular-nums">{money(amount)}</strong>{" "}
                <span className="hidden text-xs text-muted-foreground @3xl/main:inline">
                  {((100 * amount) / cash).toFixed(1)}%
                </span>
              </div>
            </div>
          );
        })}
      </div>
    );
  }
  return (
    <div>
      {invested > 0 && (
        <div
          className="grid h-(--flow-height) grid-cols-12 items-center text-xs @2xl/main:text-sm"
          style={{ "--flow-height": offset + "px" } as CSSProperties}
        >
          <span className="col-span-4 pr-2 text-right @2xl/main:col-span-3">
            Payroll deductions
          </span>
          <div
            className="col-span-4 h-(--flow-height) border-x-8 border-(--investment-deferred) bg-(--investment-deferred)/30 @2xl/main:col-span-6"
            style={
              {
                "--flow-height": Math.max(1, pay) + "px",
              } as CSSProperties
            }
          />
          <span className="col-span-4 pl-2 @2xl/main:col-span-3">
            Invested
            <br />
            <strong>{money(invested)}</strong>
          </span>
        </div>
      )}
      {left.length > 0 && (
        <div className="flex items-center">
          {side(inputs, true)}
          <div
            className="h-(--flow-height) w-2 bg-positive"
            style={
              { "--flow-height": sum(left) * scale + "px" } as CSSProperties
            }
          />
          {side(outputs, false)}
        </div>
      )}
      {long && (
        <Button
          size="sm"
          variant="outline"
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? "Show fewer" : "Show all flows"}
        </Button>
      )}
    </div>
  );
}
