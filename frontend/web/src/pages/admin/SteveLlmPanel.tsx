import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
	checkSteveLlmTarget,
	getSteveLlmTarget,
	updateSteveLlmTarget,
	type SteveLlmTarget,
} from '../../api/assistantAdmin';

const STATUS_LABELS: Record<SteveLlmTarget['llm_status'], string> = {
	ok: 'Operational',
	degraded: 'Using the backup model',
	unavailable: 'Unable to connect',
	unknown: 'Not checked yet',
};

export default function SteveLlmPanel() {
	const [current, setCurrent] = useState<SteveLlmTarget | null>(null);
	const [loading, setLoading] = useState(true);
	const [loadError, setLoadError] = useState<string | null>(null);

	const [baseUrl, setBaseUrl] = useState('');
	const [model, setModel] = useState('');
	const [apiKey, setApiKey] = useState('');
	const [clearApiKey, setClearApiKey] = useState(false);

	const [checking, setChecking] = useState(false);
	const [saving, setSaving] = useState(false);
	const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

	const load = useCallback(async () => {
		setLoading(true);
		setLoadError(null);
		try {
			const data = await getSteveLlmTarget();
			setCurrent(data);
			setBaseUrl(data.base_url);
			setModel(data.model);
			setApiKey('');
			setClearApiKey(false);
		} catch (error) {
			setLoadError(error instanceof Error ? error.message : 'Could not load the model settings for Steve.');
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => {
		void load();
	}, [load]);

	const buildPayload = () => ({
		base_url: baseUrl.trim(),
		model: model.trim(),
		api_key: clearApiKey ? '' : apiKey.trim(),
		clear_api_key: clearApiKey,
	});

	const handleCheck = async () => {
		setChecking(true);
		setFeedback(null);
		try {
			const result = await checkSteveLlmTarget(buildPayload());
			setFeedback({
				kind: 'success',
				text: `Connected to ${result.base_url}, found model "${result.model}".`,
			});
		} catch (error) {
			setFeedback({
				kind: 'error',
				text: error instanceof Error ? error.message : 'Connection test failed.',
			});
		} finally {
			setChecking(false);
		}
	};

	const handleSave = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		setSaving(true);
		setFeedback(null);
		try {
			const updated = await updateSteveLlmTarget(buildPayload());
			setCurrent(updated);
			setBaseUrl(updated.base_url);
			setModel(updated.model);
			setApiKey('');
			setClearApiKey(false);
			setFeedback({
				kind: 'success',
				text: `Model settings saved (${updated.model}). Steve will use the new settings on the next request. No restart is needed.`,
			});
		} catch (error) {
			setFeedback({
				kind: 'error',
				text: error instanceof Error ? error.message : 'Could not save the model settings.',
			});
		} finally {
			setSaving(false);
		}
	};

	return (
		<>
			<section className="admin-summary" aria-label="Steve LLM summary">
				<div className="admin-summary__card">
					<span>Current model</span>
					<strong>{current?.model ?? '—'}</strong>
					<small>{current ? current.base_url : 'Settings not loaded'}</small>
				</div>
				<div className="admin-summary__card">
					<span>Model status</span>
					<strong>{current ? STATUS_LABELS[current.llm_status] : '—'}</strong>
					<small>Assistant Gateway</small>
				</div>
				<div className="admin-summary__card">
					<span>API Key</span>
					<strong>{current ? (current.has_api_key ? 'Configured' : 'Not in use') : '—'}</strong>
					<small>Stored only on the server (0600)</small>
				</div>
			</section>

			{loadError && <p className="admin-alert" role="alert">{loadError}</p>}

			<section className="admin-workspace" aria-label="Steve LLM configuration">
				<div className="admin-workspace__header">
					<div>
						<p className="admin-eyebrow">AI Assistant / Steve</p>
						<h2>Model connection settings</h2>
						<p className="admin-muted">
							Connect the Assistant Gateway to a running vLLM or OpenAI-compatible API (/v1/models, /v1/chat/completions). Test the connection before saving.
						</p>
					</div>
					<button type="button" className="admin-button" onClick={() => void load()} disabled={loading || checking || saving}>
						Reload
					</button>
				</div>

				<div className="admin-panel-body">
					{loading ? (
						<p className="admin-empty" role="status">Loading Steve settings...</p>
					) : (
						<form onSubmit={(event) => void handleSave(event)}>
							<div className="admin-form-grid">
								<label className="admin-field admin-field--wide">
									<span>API URL <b aria-hidden="true">*</b></span>
									<input
										name="base_url"
										type="url"
										placeholder="http://host.docker.internal:8000"
										value={baseUrl}
										onChange={(event) => setBaseUrl(event.target.value)}
										required
									/>
								</label>

								<label className="admin-field">
									<span>Model name <b aria-hidden="true">*</b></span>
									<input
										name="model"
										type="text"
										placeholder="qwen3:8b"
										value={model}
										onChange={(event) => setModel(event.target.value)}
										required
									/>
								</label>

								<label className="admin-field">
									<span>API Key (optional)</span>
									<input
										name="api_key"
										type="password"
										autoComplete="off"
										placeholder={current?.has_api_key ? 'Leave blank to keep the current key' : 'Leave blank if no key is required'}
										value={apiKey}
										disabled={clearApiKey}
										onChange={(event) => setApiKey(event.target.value)}
									/>
								</label>

								{current?.has_api_key && (
									<label className="admin-field admin-field--wide admin-checkbox-row">
										<input
											type="checkbox"
											checked={clearApiKey}
											onChange={(event) => {
												setClearApiKey(event.target.checked);
												if (event.target.checked) setApiKey('');
											}}
										/>
										<span>Remove the current API key and connect without a key</span>
									</label>
								)}
							</div>

							{feedback && (
								<p
									className={`admin-alert${feedback.kind === 'success' ? ' admin-alert--success' : ''}`}
									role={feedback.kind === 'error' ? 'alert' : 'status'}
									style={{ marginTop: 16 }}
								>
									{feedback.text}
								</p>
							)}

							<p className="admin-form-note">
								If the model runs on the host and the Assistant Gateway runs in Docker, use <code>http://host.docker.internal:&lt;port&gt;</code>.
							</p>

							<footer className="admin-modal__actions">
								<button
									type="button"
									className="admin-button"
									onClick={() => void handleCheck()}
									disabled={checking || saving || !baseUrl.trim() || !model.trim()}
								>
									{checking ? 'Testing...' : 'Test connection'}
								</button>
								<button
									type="submit"
									className="admin-button admin-button--primary"
									disabled={checking || saving || !baseUrl.trim() || !model.trim()}
								>
									{saving ? 'Saving...' : 'Save settings'}
								</button>
							</footer>
						</form>
					)}
				</div>
			</section>
		</>
	);
}
