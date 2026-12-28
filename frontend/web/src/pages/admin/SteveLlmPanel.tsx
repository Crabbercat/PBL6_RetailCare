import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
	checkSteveLlmTarget,
	getSteveLlmTarget,
	updateSteveLlmTarget,
	type SteveLlmTarget,
} from '../../api/assistantAdmin';

const STATUS_LABELS: Record<SteveLlmTarget['llm_status'], string> = {
	ok: 'Hoạt động bình thường',
	degraded: 'Đang dùng model dự phòng',
	unavailable: 'Không kết nối được',
	unknown: 'Chưa kiểm tra',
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
			setLoadError(error instanceof Error ? error.message : 'Không tải được cấu hình LLM của Steve.');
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
				text: `Kết nối thành công tới ${result.base_url}, tìm thấy model "${result.model}".`,
			});
		} catch (error) {
			setFeedback({
				kind: 'error',
				text: error instanceof Error ? error.message : 'Kiểm tra kết nối thất bại.',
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
				text: `Đã lưu cấu hình LLM (${updated.model}). Steve sẽ dùng cấu hình mới từ request kế tiếp, không cần khởi động lại.`,
			});
		} catch (error) {
			setFeedback({
				kind: 'error',
				text: error instanceof Error ? error.message : 'Không lưu được cấu hình LLM.',
			});
		} finally {
			setSaving(false);
		}
	};

	return (
		<>
			<section className="admin-summary" aria-label="Steve LLM summary">
				<div className="admin-summary__card">
					<span>Model hiện tại</span>
					<strong>{current?.model ?? '—'}</strong>
					<small>{current ? current.base_url : 'Chưa tải cấu hình'}</small>
				</div>
				<div className="admin-summary__card">
					<span>Trạng thái LLM</span>
					<strong>{current ? STATUS_LABELS[current.llm_status] : '—'}</strong>
					<small>Assistant Gateway</small>
				</div>
				<div className="admin-summary__card">
					<span>API Key</span>
					<strong>{current ? (current.has_api_key ? 'Đã cấu hình' : 'Không dùng') : '—'}</strong>
					<small>Chỉ lưu ở phía server (0600)</small>
				</div>
			</section>

			{loadError && <p className="admin-alert" role="alert">{loadError}</p>}

			<section className="admin-workspace" aria-label="Steve LLM configuration">
				<div className="admin-workspace__header">
					<div>
						<p className="admin-eyebrow">AI Assistant / Steve</p>
						<h2>Cấu hình kết nối LLM</h2>
						<p className="admin-muted">
							Trỏ Assistant Gateway sang API vLLM / OpenAI-compatible đang chạy (/v1/models, /v1/chat/completions). Kiểm tra thành công trước khi ghi.
						</p>
					</div>
					<button type="button" className="admin-button" onClick={() => void load()} disabled={loading || checking || saving}>
						Tải lại
					</button>
				</div>

				<div className="admin-panel-body">
					{loading ? (
						<p className="admin-empty" role="status">Đang tải cấu hình Steve...</p>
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
									<span>Tên model <b aria-hidden="true">*</b></span>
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
									<span>API Key (tùy chọn)</span>
									<input
										name="api_key"
										type="password"
										autoComplete="off"
										placeholder={current?.has_api_key ? 'Để trống để giữ key hiện tại' : 'Bỏ trống nếu API không cần khóa'}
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
										<span>Xóa API Key hiện tại (chuyển sang kết nối không cần khóa)</span>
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
								Nếu model chạy trên máy host và Assistant Gateway chạy trong Docker, dùng <code>http://host.docker.internal:&lt;cổng&gt;</code>.
							</p>

							<footer className="admin-modal__actions">
								<button
									type="button"
									className="admin-button"
									onClick={() => void handleCheck()}
									disabled={checking || saving || !baseUrl.trim() || !model.trim()}
								>
									{checking ? 'Đang kiểm tra...' : 'Kiểm tra kết nối'}
								</button>
								<button
									type="submit"
									className="admin-button admin-button--primary"
									disabled={checking || saving || !baseUrl.trim() || !model.trim()}
								>
									{saving ? 'Đang lưu...' : 'Lưu cấu hình'}
								</button>
							</footer>
						</form>
					)}
				</div>
			</section>
		</>
	);
}
