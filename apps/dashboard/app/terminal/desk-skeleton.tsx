export function DeskSkeleton() {
  return (
    <div className="desk-skeleton" aria-busy="true" aria-label="Loading ledger">
      <div className="sk sk-bar" />
      <div className="sk sk-title" />
      <div className="sk sk-chart" />
      <div className="sk sk-card" />
      <div className="sk sk-card" />
    </div>
  );
}
