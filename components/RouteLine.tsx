import { STATUS_META, STEPS } from "@/lib/status";
import type { ParcelStatus, ProgressStep } from "@/lib/types";

/** The parcel's journey as a line of six stops; the tape marker sits on the current one. */
export function RouteLine({ step, status }: { step: ProgressStep; status: ParcelStatus }) {
  const tone = STATUS_META[status].tone;
  const done = status === "delivered";
  return (
    <ol className={`route tone-${tone}`} aria-label={`Progress: ${STEPS[step]}`}>
      {STEPS.map((label, i) => {
        const state = i < step || (done && i === step) ? "passed" : i === step ? "current" : "ahead";
        return (
          <li key={label} className={`route-stop ${state}`} aria-current={state === "current" ? "step" : undefined}>
            <span className="route-dot" aria-hidden />
            <span className="route-label">{state === "current" && status === "pickup" ? "Ready for pickup" : label}</span>
          </li>
        );
      })}
    </ol>
  );
}
