import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'

type FieldKind = 'text' | 'number' | 'decimal' | 'datetime' | 'textarea' | 'status' | 'movement'

type Field = {
  key: string
  label: string
  kind?: FieldKind
  required?: boolean
}

type TableDefinition = {
  name: string
  label: string
  group: 'Catalog' | 'Inventory' | 'Procurement'
  id: string
  fields: Field[]
}

type Row = Record<string, string | number | null>
type FormValues = Record<string, string>

const tableDefinitions: TableDefinition[] = [
  {
    name: 'categories', label: 'Categories', group: 'Catalog', id: 'category_id',
    fields: [
      { key: 'parent_id', label: 'Danh mục cha', kind: 'number' },
      { key: 'name', label: 'Tên danh mục', required: true },
      { key: 'description', label: 'Mô tả', kind: 'textarea' }
    ]
  },
  {
    name: 'products', label: 'Products', group: 'Catalog', id: 'product_id',
    fields: [
      { key: 'category_id', label: 'Mã danh mục', kind: 'number' },
      { key: 'name', label: 'Tên sản phẩm', required: true },
      { key: 'brand', label: 'Thương hiệu' },
      { key: 'description', label: 'Mô tả', kind: 'textarea' },
      { key: 'status', label: 'Trạng thái', kind: 'status' }
    ]
  },
  {
    name: 'product_variants', label: 'Product variants', group: 'Catalog', id: 'variant_id',
    fields: [
      { key: 'product_id', label: 'Mã sản phẩm', kind: 'number', required: true },
      { key: 'sku', label: 'SKU', required: true },
      { key: 'name', label: 'Tên phiên bản', required: true },
      { key: 'specifications', label: 'Thông số', kind: 'textarea' },
      { key: 'status', label: 'Trạng thái', kind: 'status' },
      { key: 'image_url', label: 'URL hình ảnh' }
    ]
  },
  {
    name: 'product_prices', label: 'Product prices', group: 'Catalog', id: 'price_id',
    fields: [
      { key: 'variant_id', label: 'Mã phiên bản', kind: 'number', required: true },
      { key: 'price', label: 'Giá bán', kind: 'decimal', required: true },
      { key: 'start_at', label: 'Bắt đầu', kind: 'datetime' },
      { key: 'end_at', label: 'Kết thúc', kind: 'datetime' }
    ]
  },
  {
    name: 'warehouses', label: 'Warehouses', group: 'Inventory', id: 'warehouse_id',
    fields: [
      { key: 'name', label: 'Tên kho', required: true },
      { key: 'address', label: 'Địa chỉ', kind: 'textarea' },
      { key: 'status', label: 'Trạng thái', kind: 'status' }
    ]
  },
  {
    name: 'inventory', label: 'Stock levels', group: 'Inventory', id: 'inventory_id',
    fields: [
      { key: 'warehouse_id', label: 'Mã kho', kind: 'number', required: true },
      { key: 'variant_id', label: 'Mã phiên bản', kind: 'number', required: true },
      { key: 'quantity', label: 'Số lượng', kind: 'number', required: true },
      { key: 'updated_at', label: 'Cập nhật lúc', kind: 'datetime' }
    ]
  },
  {
    name: 'inventory_transactions', label: 'Stock movements', group: 'Inventory', id: 'transaction_id',
    fields: [
      { key: 'warehouse_id', label: 'Mã kho', kind: 'number', required: true },
      { key: 'variant_id', label: 'Mã phiên bản', kind: 'number', required: true },
      { key: 'quantity', label: 'Số lượng', kind: 'number', required: true },
      { key: 'type', label: 'Loại giao dịch', kind: 'movement', required: true },
      { key: 'created_by', label: 'Người tạo', kind: 'number' }
    ]
  },
  {
    name: 'suppliers', label: 'Suppliers', group: 'Procurement', id: 'supplier_id',
    fields: [
      { key: 'name', label: 'Tên nhà cung cấp', required: true },
      { key: 'phone', label: 'Điện thoại' },
      { key: 'email', label: 'Email' },
      { key: 'address', label: 'Địa chỉ', kind: 'textarea' },
      { key: 'status', label: 'Trạng thái', kind: 'status' }
    ]
  },
  {
    name: 'purchase_orders', label: 'Purchase orders', group: 'Procurement', id: 'purchase_order_id',
    fields: [
      { key: 'supplier_id', label: 'Mã nhà cung cấp', kind: 'number', required: true },
      { key: 'created_by', label: 'Người tạo', kind: 'number' },
      { key: 'status', label: 'Trạng thái', kind: 'status' },
      { key: 'total_amount', label: 'Tổng tiền', kind: 'decimal' }
    ]
  },
  {
    name: 'purchase_order_items', label: 'Purchase order items', group: 'Procurement', id: 'item_id',
    fields: [
      { key: 'purchase_order_id', label: 'Mã đơn nhập', kind: 'number', required: true },
      { key: 'variant_id', label: 'Mã phiên bản', kind: 'number', required: true },
      { key: 'quantity', label: 'Số lượng', kind: 'number', required: true },
      { key: 'unit_price', label: 'Đơn giá', kind: 'decimal', required: true }
    ]
  }
]

const groups = ['Catalog', 'Inventory', 'Procurement'] as const

async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers
    }
  })

  if (!response.ok) {
    let message = `Request failed (${response.status})`
    try {
      const body = await response.json() as { message?: string; detail?: string }
      message = body.message || body.detail || message
    } catch {
      // Keep the HTTP status message when the server response is not JSON.
    }
    throw new Error(message)
  }

  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}

function localDateTime(value: string | number | null | undefined): string {
  if (value == null) return ''
  return String(value).replace(' ', 'T').slice(0, 16)
}

function displayValue(value: string | number | null): string {
  if (value == null || value === '') return '—'
  return String(value)
}

function App() {
  const [activeTable, setActiveTable] = useState(tableDefinitions[0].name)
  const [rows, setRows] = useState<Row[]>([])
  const [availableTables, setAvailableTables] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [search, setSearch] = useState('')
  const [dialogMode, setDialogMode] = useState<'create' | 'edit' | null>(null)
  const [editingRow, setEditingRow] = useState<Row | null>(null)
  const [formValues, setFormValues] = useState<FormValues>({})
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')

  const table = tableDefinitions.find((item) => item.name === activeTable) ?? tableDefinitions[0]
  const visibleFields = table.fields
  const filteredRows = rows.filter((row) =>
    Object.values(row).some((value) => String(value ?? '').toLowerCase().includes(search.toLowerCase()))
  )

  async function loadRows() {
    setLoading(true)
    setLoadError('')
    try {
      const [tableNames, tableRows] = await Promise.all([
        apiRequest<string[]>('/api/tables'),
        apiRequest<Row[]>(`/api/${activeTable}`)
      ])
      setAvailableTables(tableNames)
      setRows(tableRows)
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Không thể tải dữ liệu.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadRows()
  }, [activeTable])

  function openCreate() {
    setEditingRow(null)
    setFormValues(Object.fromEntries(visibleFields.map((field) => [field.key, ''])))
    setDialogMode('create')
  }

  function openEdit(row: Row) {
    setEditingRow(row)
    setFormValues(Object.fromEntries(visibleFields.map((field) => {
      const value = row[field.key]
      return [field.key, field.kind === 'datetime' ? localDateTime(value) : value == null ? '' : String(value)]
    })))
    setDialogMode('edit')
  }

  function closeDialog() {
    if (saving) return
    setDialogMode(null)
    setEditingRow(null)
  }

  function updateFormValue(key: string, value: string) {
    setFormValues((current) => ({ ...current, [key]: value }))
  }

  async function saveRow(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setNotice('')

    const payload = Object.fromEntries(visibleFields.map((field) => {
      const value = formValues[field.key]?.trim() ?? ''
      if (value === '') return [field.key, null]
      if (field.kind === 'number' || field.kind === 'decimal') return [field.key, Number(value)]
      return [field.key, value]
    }))

    try {
      const editingId = editingRow?.[table.id]
      await apiRequest(`/api/${activeTable}${dialogMode === 'edit' ? `/${editingId}` : ''}`, {
        method: dialogMode === 'edit' ? 'PUT' : 'POST',
        body: JSON.stringify(payload)
      })
      setDialogMode(null)
      setEditingRow(null)
      setNotice(dialogMode === 'edit' ? 'Đã cập nhật bản ghi.' : 'Đã thêm bản ghi mới.')
      await loadRows()
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Không thể lưu bản ghi.')
    } finally {
      setSaving(false)
    }
  }

  async function deleteRow(row: Row) {
    const id = row[table.id]
    if (!window.confirm(`Xóa bản ghi ${String(id)} khỏi ${table.label}?`)) return
    setNotice('')
    setLoadError('')
    try {
      await apiRequest(`/api/${activeTable}/${id}`, { method: 'DELETE' })
      setNotice(`Đã xóa bản ghi ${String(id)}.`)
      await loadRows()
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Không thể xóa bản ghi.')
    }
  }

  function renderField(field: Field) {
    const commonProps = {
      id: `field-${field.key}`,
      name: field.key,
      value: formValues[field.key] ?? '',
      required: field.required,
      onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
        updateFormValue(field.key, event.target.value)
    }

    return (
      <label className={`form-field ${field.kind === 'textarea' ? 'form-field-wide' : ''}`} key={field.key} htmlFor={commonProps.id}>
        <span>{field.label}{field.required && <b aria-hidden="true"> *</b>}</span>
        {field.kind === 'textarea' ? (
          <textarea {...commonProps} rows={3} />
        ) : field.kind === 'status' || field.kind === 'movement' ? (
          <select {...commonProps}>
            <option value="">Chọn giá trị</option>
            {field.kind === 'movement'
              ? <><option value="IN">IN · Nhập kho</option><option value="OUT">OUT · Xuất kho</option></>
              : <><option value="ACTIVE">ACTIVE · Đang hoạt động</option><option value="INACTIVE">INACTIVE · Ngừng hoạt động</option></>}
          </select>
        ) : (
          <input
            {...commonProps}
            type={field.kind === 'number' || field.kind === 'decimal' ? 'number' : field.kind === 'datetime' ? 'datetime-local' : 'text'}
            step={field.kind === 'decimal' ? '0.01' : field.kind === 'number' ? '1' : undefined}
          />
        )}
        <small>{field.key}</small>
      </label>
    )
  }

  return (
    <div className="workspace-shell">
      <aside className="sidebar">
        <a className="brand" href="/inventory/" aria-label="RetailCare Data Desk">
          <span className="brand-mark">R<span>+</span></span>
          <span className="brand-copy"><strong>retailcare</strong><small>DATA DESK</small></span>
        </a>
        <div className="sidebar-rule" />
        <div className="nav-heading">DATABASE</div>
        <nav className="table-nav" aria-label="Database tables">
          {groups.map((group) => (
            <section className="nav-group" key={group}>
              <h2>{group}</h2>
              {tableDefinitions.filter((item) => item.group === group).map((item) => (
                <button
                  className={`nav-item ${activeTable === item.name ? 'is-active' : ''}`}
                  key={item.name}
                  onClick={() => { setActiveTable(item.name); setSearch(''); setNotice('') }}
                  type="button"
                >
                  <span className="nav-dot" />
                  <span>{item.label}</span>
                  {availableTables.includes(item.name) && <span className="nav-count">{activeTable === item.name ? rows.length : ''}</span>}
                </button>
              ))}
            </section>
          ))}
        </nav>
        <div className="sidebar-footer">
          <span className="connection-led" />
          <span><strong>Database connected</strong><small>PostgreSQL · localhost</small></span>
        </div>
      </aside>

      <main className="main-panel">
        <header className="topbar">
          <div className="breadcrumb"><span>Data workspace</span><span>/</span><strong>{table.group}</strong></div>
          <div className="topbar-meta"><span className="api-pulse" /> API online <span className="topbar-divider" /> <span>Local environment</span></div>
        </header>

        <section className="page-content">
          <div className="page-heading">
            <div>
              <p className="eyebrow">{table.group.toUpperCase()} <span> / </span> TABLE MANAGEMENT</p>
              <div className="title-line"><h1>{table.label}</h1><span className="table-chip">{activeTable}</span></div>
              <p className="page-description">Xem và quản lý bản ghi trực tiếp trong cơ sở dữ liệu RetailCare.</p>
            </div>
            <button className="primary-button" onClick={openCreate} type="button"><span aria-hidden="true">+</span> Thêm bản ghi</button>
          </div>

          <div className="overview-strip">
            <div className="overview-item"><span className="overview-label">BẢN GHI</span><strong>{loading ? '...' : rows.length.toLocaleString('vi-VN')}</strong></div>
            <div className="overview-item"><span className="overview-label">BẢNG</span><strong>{tableDefinitions.findIndex((item) => item.name === activeTable) + 1}<small> / {tableDefinitions.length}</small></strong></div>
            <div className="overview-item overview-note"><span className="overview-label">DATABASE</span><strong>Inventory <span className="database-status">● Connected</span></strong></div>
            <button className="refresh-button" onClick={() => void loadRows()} type="button" title="Tải lại dữ liệu"><span aria-hidden="true">↻</span> Tải lại</button>
          </div>

          <div className="table-toolbar">
            <div className="table-toolbar-title"><h2>Toàn bộ bản ghi</h2><span>{filteredRows.length} kết quả</span></div>
            <label className="search-box">
              <span aria-hidden="true">⌕</span>
              <input aria-label="Tìm trong bảng" onChange={(event) => setSearch(event.target.value)} placeholder="Tìm theo giá trị..." value={search} />
              {search && <button onClick={() => setSearch('')} type="button" aria-label="Xóa nội dung tìm kiếm">×</button>}
            </label>
          </div>

          {loadError && <div className="alert alert-error" role="alert"><strong>Không thể hoàn tất yêu cầu.</strong><span>{loadError}</span><button onClick={() => void loadRows()} type="button">Thử lại</button></div>}
          {notice && !loadError && <div className="alert alert-success" role="status"><span className="success-mark">✓</span>{notice}<button onClick={() => setNotice('')} type="button" aria-label="Đóng thông báo">×</button></div>}

          <div className="data-frame">
            <div className="data-scroll">
              <table>
                <thead>
                  <tr>
                    <th className="id-column">{table.id}</th>
                    {visibleFields.map((field) => <th key={field.key}>{field.label}</th>)}
                    <th className="actions-column">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr><td className="table-message" colSpan={visibleFields.length + 2}>Đang tải dữ liệu từ PostgreSQL...</td></tr>
                  ) : filteredRows.length === 0 ? (
                    <tr><td className="table-message" colSpan={visibleFields.length + 2}>
                      <div className="empty-state"><span className="empty-glyph">∅</span><strong>{search ? 'Không tìm thấy bản ghi' : 'Bảng chưa có dữ liệu'}</strong><small>{search ? 'Thử từ khóa khác hoặc xóa tìm kiếm.' : 'Thêm bản ghi đầu tiên để bắt đầu.'}</small>{!search && <button className="text-button" onClick={openCreate} type="button">+ Thêm bản ghi</button>}</div>
                    </td></tr>
                  ) : filteredRows.map((row) => (
                    <tr key={String(row[table.id])}>
                      <td className="id-cell">{displayValue(row[table.id])}</td>
                      {visibleFields.map((field) => (
                        <td key={field.key} title={displayValue(row[field.key])}>
                          {field.key === 'status' || field.key === 'type'
                            ? <span className={`value-tag tag-${String(row[field.key] ?? '').toLowerCase()}`}>{displayValue(row[field.key])}</span>
                            : <span className={field.kind === 'decimal' || field.key === 'quantity' ? 'numeric-value' : ''}>{displayValue(row[field.key])}</span>}
                        </td>
                      ))}
                      <td className="row-actions"><button className="row-action edit-action" onClick={() => openEdit(row)} type="button">Sửa</button><button className="row-action delete-action" onClick={() => void deleteRow(row)} type="button">Xóa</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <footer className="table-footer"><span>Hiển thị {loading ? 0 : filteredRows.length} / {rows.length} bản ghi</span><span>Khóa chính <code>{table.id}</code></span></footer>
          </div>

          {!availableTables.includes(activeTable) && !loading && !loadError && <div className="alert alert-error" role="alert">Bảng này chưa tồn tại trong schema database hiện kết nối.</div>}
          <footer className="page-footer"><span>RETAILCARE <span>·</span> INVENTORY SERVICE</span><span>Local data console</span></footer>
        </section>
      </main>

      {dialogMode && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) closeDialog() }}>
          <section aria-labelledby="dialog-title" aria-modal="true" className="edit-dialog" role="dialog">
            <header className="dialog-header">
              <div><p className="eyebrow">{dialogMode === 'edit' ? 'UPDATE RECORD' : 'NEW RECORD'}</p><h2 id="dialog-title">{dialogMode === 'edit' ? 'Sửa bản ghi' : 'Thêm bản ghi'}</h2></div>
              <button className="close-button" onClick={closeDialog} type="button" aria-label="Đóng">×</button>
            </header>
            <div className="record-reference"><span>{activeTable}</span>{dialogMode === 'edit' && <span>{table.id}: {String(editingRow?.[table.id])}</span>}</div>
            <form onSubmit={(event) => void saveRow(event)}>
              <div className="form-grid">{visibleFields.map(renderField)}</div>
              <div className="form-note"><span>*</span> Trường cần nhập. Mã ID được database tự sinh.</div>
              <footer className="dialog-actions"><button className="secondary-button" disabled={saving} onClick={closeDialog} type="button">Hủy</button><button className="primary-button" disabled={saving} type="submit">{saving ? 'Đang lưu...' : dialogMode === 'edit' ? 'Lưu thay đổi' : 'Tạo bản ghi'}</button></footer>
            </form>
          </section>
        </div>
      )}
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<App />)