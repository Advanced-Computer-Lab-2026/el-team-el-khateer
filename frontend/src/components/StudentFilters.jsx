
const WORKFLOW_STATUSES = [
  'Schedule Not Assigned', 'Schedule Assigned', 'Swap Request Open', 'Swap Completed', 'Swap Withdrawn', 'Swap Expired',
  'Not Started', 'Draft', 'Ready for Student Review', 'Change Request Pending',
  'Pending Approval', 'Awaiting Payment Choice', 'Deferred to Next Installment',
  'Ready to Process', 'Processed', 'Reopened',
];

export const EMPTY_FILTERS = {
  search: '', studentType: '', advisor: '', major: '', currentSemester: '',
  academicStanding: '', workflowStatus: '', blockingStep: '', accountStatus: '',
};

function Select({ label, name, value, onChange, options }) {
  return (
    <label>
      {label}{' '}
      <select name={name} value={value} onChange={onChange}>
        <option value="">All</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </label>
  );
}

const simple = (arr) => arr.map((v) => ({ value: v, label: v }));

// Controlled component: the parent owns `filters` and decides when to fetch.
export default function StudentFilters({ filters, onChange, onClear, advisors = [], semesters = [], blockingSteps = [] }) {
  const handle = (e) => onChange({ ...filters, [e.target.name]: e.target.value });

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', margin: '0.5rem 0' }}>
      <input
        name="search"
        type="search"
        placeholder="Search by student ID, name or email"
        value={filters.search}
        onChange={handle}
        style={{ minWidth: '280px' }}
      />
      <Select label="Type" name="studentType" value={filters.studentType} onChange={handle}
        options={[{ value: 'normal', label: 'Normal' }, { value: 'advising', label: 'Advising' }]} />
      <Select label="Advisor" name="advisor" value={filters.advisor} onChange={handle}
        options={advisors.map((a) => ({ value: a._id, label: a.fullName }))} />
      <Select label="Major" name="major" value={filters.major} onChange={handle} options={simple(['CS', 'DMET'])} />
      <Select label="Semester" name="currentSemester" value={filters.currentSemester} onChange={handle}
        options={semesters.map((s) => ({ value: String(s), label: String(s) }))} />
      <Select label="Standing" name="academicStanding" value={filters.academicStanding} onChange={handle}
        options={simple(['Probation', 'Good Academic Standing'])} />
      <Select label="Workflow status" name="workflowStatus" value={filters.workflowStatus} onChange={handle}
        options={simple(WORKFLOW_STATUSES)} />
      <Select label="Blocking step" name="blockingStep" value={filters.blockingStep} onChange={handle}
        options={simple(blockingSteps)} />
      <Select label="Account" name="accountStatus" value={filters.accountStatus} onChange={handle}
        options={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }]} />
      <button type="button" onClick={onClear}>Clear filters</button>
    </div>
  );
}