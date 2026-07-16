import type { 
  BookingDetails, 
  Booking,
  BookingField
} from "@workspace/api-client-react/src/generated/api.schemas";

function FieldRow({ 
  label, 
  field, 
  index 
}: { 
  label: string; 
  field: BookingField; 
  index: number 
}) {
  return (
    <div className="field-row" style={{ animationDelay: `${index * 0.08}s` }}>
      <span className="field-label">
        {label}
        {field.reasonAsked && (
          <span className="why">
            <span>?</span>
            <span className="tip">{field.reasonAsked}</span>
          </span>
        )}
      </span>
      <span className="field-value">
        {field.value || "—"}{" "}
        <span className={`status-badge ${field.confidence}`}>
          {field.confidence}
        </span>
      </span>
    </div>
  );
}

export function ContextRail({
  bookingDetails,
  toolLog,
  activeBooking,
  onConfirmBooking
}: {
  bookingDetails: BookingDetails;
  toolLog: string[];
  activeBooking: Booking | null;
  onConfirmBooking: (id: number, confirmed: boolean) => void;
}) {
  return (
    <aside className="rail fade-rise" style={{ animationDelay: ".16s" }}>
      <div>
        <h2>What I've got so far</h2>
        <div className="info-card">
          <FieldRow label="Reason" field={bookingDetails.reason} index={0} />
          <FieldRow label="Specialty" field={bookingDetails.specialty} index={1} />
          <FieldRow label="Doctor" field={bookingDetails.doctor} index={2} />
          <FieldRow label="Date" field={bookingDetails.date} index={3} />
          <FieldRow label="Time" field={bookingDetails.time} index={4} />
          <FieldRow label="Email" field={bookingDetails.email} index={5} />
          <FieldRow label="Insurance" field={bookingDetails.insurancePlan} index={6} />
        </div>
      </div>

      <div>
        <h2>Behind the scenes</h2>
        <div className="info-card">
          <details className="tool-log">
            <summary>Tool calls ({toolLog.length})</summary>
            <pre>
              {toolLog.length > 0 ? toolLog.join("\n") : "// nothing yet"}
            </pre>
          </details>
        </div>
      </div>

      {activeBooking?.confirmationStatus === "pending" && (
        <div>
          <div className="info-card confirm-card">
            <h3>24h before your visit</h3>
            <p>
              We'll check in the day before to make sure you can still make it — a "no" instantly frees the slot for someone on the waitlist.
            </p>
            <div className="confirm-actions">
              <button 
                className="yes" 
                onClick={() => onConfirmBooking(activeBooking.id, true)}
              >
                Still coming
              </button>
              <button 
                onClick={() => onConfirmBooking(activeBooking.id, false)}
              >
                Need to move it
              </button>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}