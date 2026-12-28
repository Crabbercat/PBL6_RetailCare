import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search, ShieldCheck, Trash2, X } from 'lucide-react';
import SteveLlmPanel from './SteveLlmPanel';
import {
	createAdminRecord,
	deleteAdminRecord,
	getOutboxMonitoring, getOrderOperations,
	listAdminRecords,
	updateAdminRecord,
	type OutboxMonitoring,
} from '../../api/admin';
import {
	ADMIN_ENTITIES,
	ADMIN_GROUPS,
	getAdminEntity,
	getRecordKey,
	getRecordLabel,
	type AdminCollection,
	type AdminField,
	type AdminRecord,
} from './adminSchema';
import './Admin.css';

type RecordsByCollection = Partial<Record<AdminCollection, AdminRecord[]>>;

const orderTransitions: Record<string, string[]> = {
	PENDING: ['CONFIRMED', 'CANCELLED'],
	CONFIRMED: ['PROCESSING', 'CANCELLED'],
	PROCESSING: ['COMPLETED'],
};

function statusChoices(collection: AdminCollection, record: AdminRecord | null) {
	if (collection === 'orders' && record) return orderTransitions[String(record.status)] ?? [];
	if (collection === 'payment_cases' && record) return ['REQUESTED','PENDING'].includes(String(record.status)) ? ['APPROVED','REJECTED'] : [];
	if (collection === 'product_units' && record) {
		const choices: Record<string,string[]> = { REGISTERED:['SOLD','RETIRED'], SOLD:['RETURNED','DEFECTIVE'], RETURNED:['REGISTERED','RETIRED'], DEFECTIVE:['RETIRED'] };
		return choices[String(record.status)] ?? [];
	}
	if (collection !== 'payments') return null;
	if (!record) return ['PENDING'];
	if (record.status !== 'PENDING') return [];
	return record.method === 'COD' ? ['SUCCESS', 'FAILED', 'CANCELLED'] : ['FAILED', 'CANCELLED'];
}

function formatCell(value: unknown, field: AdminField | undefined) {
	if (value === null || value === undefined || value === '') return '—';
	if (field?.type === 'datetime-local' && typeof value === 'string') {
		const date = new Date(value);
		return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
	}
	return String(value);
}

function getFieldValue(record: AdminRecord | null, field: AdminField) {
	const value = record?.[field.name];
	if (field.type === 'datetime-local' && typeof value === 'string') {
		const date = new Date(value);
		return Number.isNaN(date.getTime()) ? value : new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
	}
	return value === null || value === undefined ? '' : String(value);
}

type AdminSection = AdminCollection | 'steve-llm';

export default function Admin() {
	const [activeSection, setActiveSection] = useState<AdminSection>('customers');
	const selectedCollection: AdminCollection = activeSection === 'steve-llm' ? 'customers' : activeSection;
	const [recordsByCollection, setRecordsByCollection] = useState<RecordsByCollection>({});
	const [loading, setLoading] = useState(true);
	const [loadError, setLoadError] = useState<string | null>(null);
	const [mutationError, setMutationError] = useState<string | null>(null);
	const [search, setSearch] = useState('');
	const [editing, setEditing] = useState<AdminRecord | null>(null);
	const [formValues, setFormValues] = useState<Record<string, string | number | boolean>>({});
	const [saving, setSaving] = useState(false);
	const [outbox, setOutbox] = useState<OutboxMonitoring | null>(null);
	const [outboxError, setOutboxError] = useState<string | null>(null);

	useEffect(() => {
		let mounted = true;
		const refresh = () => {
			getOutboxMonitoring()
				.then((snapshot) => { if (mounted) { setOutbox(snapshot); setOutboxError(null); } })
				.catch((error: unknown) => {
					if (!mounted) return;
					setOutbox(null);
					setOutboxError(error instanceof Error ? error.message : 'Unable to load data.');
				});
		};
		refresh();
		const timer = window.setInterval(refresh, 60_000);
		return () => { mounted = false; window.clearInterval(timer); };
	}, []);

	const loadAll = useCallback(async () => {
		setLoading(true);
		setLoadError(null);
		const results = await Promise.allSettled(
			ADMIN_ENTITIES.map(({ collection }) => listAdminRecords(collection)),
		);
		const records: RecordsByCollection = {};
		const errors: string[] = [];
		results.forEach((result, index) => {
			const { collection } = ADMIN_ENTITIES[index];
			if (result.status === 'fulfilled') records[collection] = result.value;
			else errors.push(collection + ': ' + (result.reason instanceof Error ? result.reason.message : 'Request failed'));
		});
		setRecordsByCollection(records);
		setLoadError(errors.join('; ') || null);
		setLoading(false);
	}, []);

	useEffect(() => {
		void loadAll();
	}, [loadAll]);

	const entity = getAdminEntity(selectedCollection);
	const statuses = statusChoices(selectedCollection, editing);
	const statusOnlyCollections = ['orders', 'payments', 'payment_cases', 'product_units'];
	const createFields: AdminField[] = entity.collection === 'payment_cases' ? [
		{ name:'payment_id', label:'Payment ID', type:'number', required:true },
		{ name:'type', label:'Request type', type:'text', required:true },
		{ name:'amount', label:'Amount', type:'number', required:true },
		{ name:'reason', label:'Reason', type:'textarea', required:true },
		...(formValues.type==='RETURN' ? [
			{ name:'order_item_id', label:'Order item ID', type:'number' as const, required:true },
			{ name:'quantity', label:'Quantity', type:'number' as const, required:true },
		] : [])
	] : entity.collection === 'payments'
		? entity.fields
		: entity.fields.filter((field) => field.name !== 'status');
	const formFields = statusOnlyCollections.includes(entity.collection)
		? editing
			? entity.fields.filter((field) => field.name === 'status' || field.name === 'decision_reason')
			: createFields
		: entity.fields;
	const records = recordsByCollection[selectedCollection] ?? [];
	const visibleRecords = useMemo(() => {
		const normalizedSearch = search.trim().toLocaleLowerCase();
		if (!normalizedSearch) return records;
		return records.filter((record) => entity.columns.some((column) =>
			String(record[column] ?? '').toLocaleLowerCase().includes(normalizedSearch),
		));
	}, [entity, records, search]);

	const openForm = (record?: AdminRecord) => {
		setEditing(record ?? null);
		const fields = statusOnlyCollections.includes(entity.collection)
			? record
				? entity.fields.filter((field) => field.name === 'status' || field.name === 'decision_reason')
				: createFields
			: entity.fields;
		setFormValues(record
			? Object.fromEntries(fields.map((field) => [field.name, getFieldValue(record, field)]))
			: Object.fromEntries(fields.map((field) => [field.name, ''])));
		setMutationError(null);
	};

	const closeForm = () => {
		setEditing(null);
		setFormValues({});
		setMutationError(null);
	};

	const selectSection = (section: AdminSection) => {
		setActiveSection(section);
		setSearch('');
		closeForm();
	};

	const saveRecord = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		setSaving(true);
		setMutationError(null);
		try {
			const payload: AdminRecord = {};
			for (const field of formFields) {
				const value = formValues[field.name];
				if (value === '' && !field.required) {
					payload[field.name] = null;
				} else if (field.type === 'number' || field.type === 'external-id') {
					payload[field.name] = value === '' ? null : Number(value);
				} else if (field.type === 'reference') {
					payload[field.name] = value === '' ? null : Number(value);
				} else if (field.type === 'datetime-local') {
					payload[field.name] = value ? new Date(String(value)).toISOString() : null;
				} else {
					payload[field.name] = value;
				}
			}

			if (editing) {
				if (selectedCollection === 'product_units') {
					if (payload.status === 'RETIRED' && !window.confirm('Confirm retirement has been approved?')) return;
					if (payload.status === 'REGISTERED' && !window.confirm('Confirm inspection passed?')) return;
					payload.retirement_approved = payload.status === 'RETIRED';
					payload.inspection_passed = payload.status === 'REGISTERED';
				}
				await updateAdminRecord(selectedCollection, selectedCollection === 'product_units' ? String(editing.serial_number) : getRecordKey(entity, editing), payload);
			} else {
				await createAdminRecord(selectedCollection, payload);
			}
			const updatedRecords = await listAdminRecords(selectedCollection);
			setRecordsByCollection((current) => ({ ...current, [selectedCollection]: updatedRecords }));
			closeForm();
		} catch (error) {
			setMutationError(error instanceof Error ? error.message : 'Unable to save this record');
		} finally {
			setSaving(false);
		}
	};

	const removeRecord = async (record: AdminRecord) => {
		const label = getRecordLabel(entity, record);
		if (!window.confirm(`Delete ${entity.label.toLocaleLowerCase()} ${label}?`)) return;
		setMutationError(null);
		try {
			await deleteAdminRecord(selectedCollection, getRecordKey(entity, record));
			const updatedRecords = await listAdminRecords(selectedCollection);
			setRecordsByCollection((current) => ({ ...current, [selectedCollection]: updatedRecords }));
			if (editing && getRecordKey(entity, editing) === getRecordKey(entity, record)) closeForm();
		} catch (error) {
			setMutationError(error instanceof Error ? error.message : 'Unable to delete this record');
		}
	};

	const referenceLabel = (field: AdminField, value: unknown) => {
		if (!field.reference || value === null || value === undefined) return formatCell(value, field);
		const referencedEntity = getAdminEntity(field.reference);
		const referencedRecords = recordsByCollection[field.reference] ?? [];
		const referenced = referencedRecords.find((record) =>
			String(record[referencedEntity.idField ?? '']) === String(value),
		);
		return referenced ? getRecordLabel(referencedEntity, referenced) : `#${String(value)}`;
	};

	const totalRecords = Object.values(recordsByCollection).reduce((total, list) => total + (list?.length ?? 0), 0);

	return (
		<div className="admin-page">
			<aside className="admin-sidebar" aria-label="Administration sections">
				<div className="admin-sidebar__brand">
					<span className="admin-sidebar__icon"><ShieldCheck size={20} /></span>
					<div><strong>RetailCare</strong><span>Management</span></div>
				</div>
				<nav className="admin-nav">
					<Link className="admin-nav__item" to="/admin/inventory">Catalog &amp; inventory</Link>
					{ADMIN_GROUPS.map((group) => (
						<div className="admin-nav__group" key={group.label}>
							<p className="admin-nav__heading">{group.label}</p>
							{group.collections.map((collection) => {
								const item = getAdminEntity(collection);
								return (
									<button
										type="button"
										key={collection}
										className={`admin-nav__item${activeSection === collection ? ' is-active' : ''}`}
										onClick={() => selectSection(collection)}
									>
										<span>{item.plural}</span>
										<span className="admin-nav__count">{recordsByCollection[collection]?.length ?? 0}</span>
									</button>
								);
							})}
						</div>
					))}
					<div className="admin-nav__group">
						<p className="admin-nav__heading">AI Assistant</p>
						<button
							type="button"
							className={`admin-nav__item${activeSection === 'steve-llm' ? ' is-active' : ''}`}
							onClick={() => selectSection('steve-llm')}
						>
							<span>Steve (LLM)</span>
						</button>
					</div>
				</nav>
			</aside>

			<main className="admin-main">
				<header className="admin-topbar">
					<div>
						<p className="admin-eyebrow">RetailCare / Administration</p>
						<h1>Management workspace</h1>
					</div>
					<div className="admin-topbar__meta"><span className="admin-status-dot" /> Spring Boot · REST API</div>
				</header>

				<div className="admin-content">
					{activeSection === 'steve-llm' ? (
						<SteveLlmPanel />
					) : (
						<>
					<section className="admin-summary" aria-label="Workspace summary">
						<div className="admin-summary__card">
							<span>Backend resources</span><strong>{ADMIN_ENTITIES.length}</strong><small>Sales Service endpoints</small>
						</div>
						<div className="admin-summary__card">
							<span>Loaded records</span><strong>{totalRecords}</strong><small>Across supported resources</small>
						</div>
						<div className="admin-summary__card">
							<span>Current section</span><strong>{records.length}</strong><small>{entity.plural}</small>
						</div>
					</section>

					<section className="admin-workspace" aria-label="Inventory outbox monitoring">
						<div className="admin-workspace__header">
							<div>
								<p className="admin-eyebrow">Sales / Inventory operations</p>
								<h2>Outbox monitoring</h2>
								<p className="admin-muted">Updated every minute. Retry attempts count extra delivery attempts since data retention began.</p>
							</div>
						</div>
						<OrderLookup />
						{outboxError && <p className="admin-alert" role="alert">Monitoring unavailable: {outboxError}</p>}
						{outbox && <>
							<div className="admin-summary">
								<div className="admin-summary__card"><span>Retry attempts</span><strong>{outbox.retryAttempts}</strong><small>Cumulative extra attempts</small></div>
								<div className="admin-summary__card"><span>Stale failures</span><strong>{outbox.staleFailed.length}</strong><small>FAILED over {outbox.staleFailedSeconds}s</small></div>
								{outbox.statuses.map(({ status, count }) => <div className="admin-summary__card" key={status}><span>{status}</span><strong>{count}</strong><small>Inventory operations</small></div>)}
							</div>
							{outbox.staleFailed.length > 0 && <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Operation</th><th>Order</th><th>Case</th><th>Attempts</th><th>Last error</th></tr></thead><tbody>
								{outbox.staleFailed.map((operation) => <tr key={operation.operationId}><td>{operation.operationId}</td><td>{operation.orderId}</td><td>{operation.caseId ?? '—'}</td><td>{operation.attempts}</td><td>{operation.lastError ?? '—'}</td></tr>)}
							</tbody></table></div>}
						</>}
					</section>

					{loadError && <p className="admin-alert" role="alert">Unable to load data: {loadError}</p>}
					{mutationError && <p className="admin-alert" role="alert">{mutationError}</p>}

					<section className="admin-workspace">
						<div className="admin-workspace__header">
							<div>
								<p className="admin-eyebrow">{ADMIN_GROUPS.find((group) => group.collections.includes(selectedCollection))?.label} Service</p>
								<h2>{entity.plural}</h2>
								<p className="admin-muted">Use the customer and order operations supported by Sales Service.</p>
							</div>
							<button type="button" className="admin-button admin-button--primary" onClick={() => openForm()}>
								<Plus size={17} /> Add {entity.label}
							</button>
						</div>

						<div className="admin-table-toolbar">
							<div className="admin-search">
								<Search size={17} aria-hidden="true" />
								<input
									type="search"
									placeholder={`Search ${entity.plural.toLocaleLowerCase()}...`}
									value={search}
									onChange={(event) => setSearch(event.target.value)}
									aria-label={`Search ${entity.plural}`}
								/>
							</div>
							<span>{visibleRecords.length} of {records.length} records</span>
						</div>

						{loading ? (
							<p className="admin-empty" role="status">Loading administration data...</p>
						) : records.length === 0 ? (
							<div className="admin-empty">
								<strong>No {entity.plural.toLocaleLowerCase()} yet</strong>
								<p>Create a record to start managing this database entity.</p>
								<button type="button" className="admin-button admin-button--primary" onClick={() => openForm()}>
									<Plus size={17} /> Add {entity.label}
								</button>
							</div>
						) : visibleRecords.length === 0 ? (
							<p className="admin-empty" role="status">No records match your search.</p>
						) : (
							<div className="admin-table-wrap">
								<table className="admin-table">
									<thead>
										<tr>
											{entity.columns.map((column) => (
												<th key={column} scope="col">{column.replace(/_/g, ' ')}</th>
											))}
											<th scope="col"><span className="sr-only">Actions</span></th>
										</tr>
									</thead>
									<tbody>
										{visibleRecords.map((record) => (
											<tr key={getRecordKey(entity, record)}>
												{entity.columns.map((column) => {
													const field = entity.fields.find((item) => item.name === column);
													return (
														<td key={column}>
															{field?.type === 'reference'
																? referenceLabel(field, record[column])
																: formatCell(record[column], field)}
														</td>
													);
												})}
												<td className="admin-table__actions">
													{entity.idField && (
														<button type="button" className="admin-icon-button" onClick={() => openForm(record)} aria-label={`Edit ${getRecordLabel(entity, record)}`}>Edit</button>
													)}
													{selectedCollection === 'customers' && (
														<button type="button" className="admin-icon-button admin-icon-button--danger" onClick={() => void removeRecord(record)} aria-label={`Delete ${getRecordLabel(entity, record)}`}>
															<Trash2 size={16} />
														</button>
													)}
												</td>
											</tr>
										))}
									</tbody>
								</table>
							</div>
						)}
					</section>

					{editing !== null || Object.keys(formValues).length > 0 ? (
						<div className="admin-modal-backdrop" role="presentation" onMouseDown={(event) => {
							if (event.target === event.currentTarget && !saving) closeForm();
						}}>
							<section className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="admin-form-title">
								<header className="admin-modal__header">
									<div><p className="admin-eyebrow">Sales &amp; Warranty database</p><h2 id="admin-form-title">{editing ? `Edit ${entity.label}` : `Add ${entity.label}`}</h2></div>
									<button type="button" className="admin-icon-button" aria-label="Close form" onClick={closeForm} disabled={saving}><X size={19} /></button>
								</header>
								<form onSubmit={(event) => void saveRecord(event)}>
									<div className="admin-form-grid">
										{formFields.map((field) => (
											<label className={`admin-field${field.type === 'textarea' ? ' admin-field--wide' : ''}`} key={field.name}>
												<span>{field.label}{field.required && <b aria-hidden="true"> *</b>}</span>
												{field.name === 'type' && selectedCollection === 'payment_cases' ? (
													<select required value={String(formValues.type??'')} onChange={e=>setFormValues({...formValues,type:e.target.value})}>
														<option value="">Select type</option><option>RETURN</option><option>REFUND</option><option>DISPUTE</option>
													</select>
												) : field.name === 'status' && statuses ? (
													<select name="status" required disabled={!statuses.length || saving}
														value={String(formValues.status ?? '')}
														onChange={(event) => setFormValues((current) => ({ ...current, status: event.target.value }))}>
														<option disabled value={String(editing?.status ?? '')}>
															{editing ? String(editing.status) + ' (current)' : 'Select status'}
														</option>
														{statuses.map(status => <option key={status} value={status}>{status}</option>)}
													</select>
												) : field.type === 'textarea' ? (
													<textarea
														name={field.name}
														value={String(formValues[field.name] ?? '')}
														onChange={(event) => setFormValues((current) => ({ ...current, [field.name]: event.target.value }))}
														required={field.required}
														rows={3}
													/>
												) : field.type === 'reference' ? (
													<select
														name={field.name}
														value={String(formValues[field.name] ?? '')}
														onChange={(event) => setFormValues((current) => ({ ...current, [field.name]: event.target.value }))}
														required={field.required}
													>
														<option value="">{field.required ? 'Select a record' : 'Not linked'}</option>
														{(recordsByCollection[field.reference!] ?? []).map((record) => {
															const referencedEntity = getAdminEntity(field.reference!);
															return <option key={getRecordKey(referencedEntity, record)} value={String(record[referencedEntity.idField ?? ''])}>{getRecordLabel(referencedEntity, record)}</option>;
														})}
													</select>
												) : field.type === 'external-id' ? (
													<>
														<input
															name={field.name}
															type="number"
															min="1"
															step="1"
															value={String(formValues[field.name] ?? '')}
															onChange={(event) => setFormValues((current) => ({ ...current, [field.name]: event.target.value }))}
															required={field.required}
														/>
													</>
												) : (
													<input
														name={field.name}
														type={field.type}
														step={field.type === 'number' ? 'any' : undefined}
														value={String(formValues[field.name] ?? '')}
														onChange={(event) => setFormValues((current) => ({ ...current, [field.name]: event.target.value }))}
														required={field.required}
														min={field.type === 'number' && field.name === 'quantity' ? 1 : undefined}
													/>
												)}
											</label>
										))}
									</div>
									{mutationError && <p className="admin-alert" role="alert">{mutationError}</p>}
									<p className="admin-form-note">
										{statuses ? !statuses.length ? 'No manual status changes available.'
											: selectedCollection === 'orders' ? 'Complete the order only after payment succeeds.'
											: selectedCollection === 'payment_cases' ? 'Review the case before deciding.' : selectedCollection === 'product_units' ? 'Choose a valid device transition.' : !editing ? 'New payments start as PENDING.'
											: editing.method === 'COD' ? 'Collect COD after the order enters PROCESSING and stock is committed.'
											: 'Only the payment provider can confirm a successful transfer.'
										: statusOnlyCollections.includes(entity.collection)
											? editing
												? 'Orders can be updated through the backend status endpoint; order deletion is not supported.'
												: 'Create an order with one item. Product variants are managed by Inventory Service.'
											: 'Customer records are managed by Sales Service. Identity user IDs are owned by Identity Service.'}
									</p>
									<footer className="admin-modal__actions">
										<button type="button" className="admin-button" onClick={closeForm} disabled={saving}>Cancel</button>
										<button type="submit" className="admin-button admin-button--primary" disabled={saving || (statuses !== null && !statuses.includes(String(formValues.status ?? '')))}>
											{saving ? 'Saving...' : editing ? 'Save changes' : 'Create record'}
										</button>
									</footer>
								</form>
							</section>
						</div>
					) : null}
						</>
					)}
				</div>
			</main>
		</div>
	);
}

function OrderLookup() {
	const [rows, setRows] = useState<Awaited<ReturnType<typeof getOrderOperations>>>();
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState('');
	async function search(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const id = Number(new FormData(event.currentTarget).get('orderId'));
		setBusy(true);
		setError('');
		setRows(undefined);
		try { setRows(await getOrderOperations(id)); }
		catch (e) { setError(e instanceof Error ? e.message : 'Lookup failed'); }
		finally { setBusy(false); }
	}
	return <div style={{padding: 16}}>
		<form onSubmit={search} style={{display:'flex', flexWrap:'wrap', gap:8}}>
			<label className="admin-search"><Search size={16}/><input name="orderId" type="number" min="1" max="2147483647" required placeholder="Order ID" aria-label="Order ID" disabled={busy} onChange={() => {setRows(undefined); setError('');}}/></label>
			<button className="admin-button admin-button--primary" disabled={busy}>{busy ? 'Checking…' : 'Check inventory history'}</button>
		</form>
		{error && <p role="alert">{error}</p>}
		{rows?.length === 0 && <p role="status">No inventory operations for this order.</p>}
		{rows?.map(row => <article key={row.operationId} style={{marginTop:12,overflowWrap:'anywhere'}}>
			<strong>#{row.operationId} · {row.operationType} · {row.status}</strong>
			<p>Variant: {row.variantId ?? '—'} · Quantity: {row.quantity ?? '—'} · Attempts: {row.attempts}</p>
			{row.status === "RETRY" && row.nextAttemptAt && <p>Next attempt: {row.nextAttemptAt.replace('T',' ')}</p>}
			{row.lastError && <p className="admin-alert">{row.lastError}</p>}
		</article>)}
	</div>;
}
