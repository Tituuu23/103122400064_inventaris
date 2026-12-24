import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { ApiError, api, authStorage } from "./api";
import type {
  AiStatus,
  AnalyzeInventoryResponse,
  AuthUser,
  Category,
  Product,
  ProductInput,
} from "./types";
import "./App.css";

interface ChatMessage {
  id: number;
  role: "user" | "assistant";
  text: string;
}

const quickPrompts = [
  "Produk apa saja yang stoknya menipis?",
  "Berapa total nilai aset inventaris saat ini?",
  "Kategori mana yang paling banyak produknya?",
];

const emptyForm: ProductInput = {
  name: "",
  sku: "",
  description: "",
  price: 0,
  stock: 0,
  minStock: 5,
  categoryId: "",
};

const rupiah = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0,
});

function toMessage(e: unknown) {
  return e instanceof Error ? e.message : "Terjadi kesalahan";
}

function App() {
  const [user, setUser] = useState<AuthUser | null>(() =>
    authStorage.getToken() ? authStorage.getUser() : null,
  );
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authLoading, setAuthLoading] = useState(false);

  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [search, setSearch] = useState("");
  const [filterCategory, setFilterCategory] = useState("");
  const [lowOnly, setLowOnly] = useState(false);
  const [form, setForm] = useState<ProductInput>(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [newCategory, setNewCategory] = useState("");
  const [error, setError] = useState("");

  const [aiStatus, setAiStatus] = useState<AiStatus | null>(null);
  const [aiDescLoading, setAiDescLoading] = useState(false);
  const [aiAnalysis, setAiAnalysis] = useState<AnalyzeInventoryResponse | null>(
    null,
  );
  const [aiAnalyzeLoading, setAiAnalyzeLoading] = useState(false);
  const [aiQuestion, setAiQuestion] = useState("");
  const [aiChatLoading, setAiChatLoading] = useState(false);
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);

  const handleLogout = useCallback((message = "") => {
    authStorage.clear();
    setUser(null);
    setCategories([]);
    setProducts([]);
    setForm(emptyForm);
    setEditingId(null);
    setAiStatus(null);
    setAiAnalysis(null);
    setChatHistory([]);
    setAiQuestion("");
    setError(message);
  }, []);

  const handleApiError = useCallback(
    (err: unknown) => {
      if (err instanceof ApiError && err.status === 401) {
        handleLogout("Sesi berakhir, silakan masuk kembali.");
        return;
      }
      setError(toMessage(err));
    },
    [handleLogout],
  );

  async function handleAuthSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setAuthLoading(true);
    try {
      const res =
        authMode === "register"
          ? await api.register(email.trim(), password)
          : await api.login(email.trim(), password);
      authStorage.save(res);
      setUser(res.user);
      setPassword("");
    } catch (err) {
      setError(toMessage(err));
    } finally {
      setAuthLoading(false);
    }
  }

  async function loadCategories() {
    setCategories(await api.getCategories());
  }

  async function loadProducts() {
    setProducts(
      await api.getProducts({
        search,
        categoryId: filterCategory,
        lowStock: lowOnly,
      }),
    );
  }

  useEffect(() => {
    if (!user) return;
    api
      .getCategories()
      .then(setCategories)
      .catch(handleApiError);
    api
      .getAiStatus()
      .then(setAiStatus)
      .catch(handleApiError);
  }, [user, handleApiError]);

  useEffect(() => {
    if (!user) return;
    api
      .getProducts({ search, categoryId: filterCategory, lowStock: lowOnly })
      .then(setProducts)
      .catch(handleApiError);
  }, [user, search, filterCategory, lowOnly, handleApiError]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      if (editingId) await api.updateProduct(editingId, form);
      else await api.createProduct(form);
      setForm(emptyForm);
      setEditingId(null);
      await Promise.all([loadProducts(), loadCategories()]);
    } catch (err) {
      handleApiError(err);
    }
  }

  function startEdit(p: Product) {
    setEditingId(p.id);
    setForm({
      name: p.name,
      sku: p.sku,
      description: p.description ?? "",
      price: p.price,
      stock: p.stock,
      minStock: p.minStock,
      categoryId: p.categoryId,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function cancelEdit() {
    setEditingId(null);
    setForm(emptyForm);
  }

  async function handleDeleteProduct(p: Product) {
    if (!confirm(`Hapus produk "${p.name}"?`)) return;
    setError("");
    try {
      await api.deleteProduct(p.id);
      await Promise.all([loadProducts(), loadCategories()]);
    } catch (err) {
      handleApiError(err);
    }
  }

  async function handleAddCategory(e: FormEvent) {
    e.preventDefault();
    if (!newCategory.trim()) return;
    setError("");
    try {
      await api.createCategory(newCategory.trim());
      setNewCategory("");
      await loadCategories();
    } catch (err) {
      handleApiError(err);
    }
  }

  async function handleDeleteCategory(c: Category) {
    if (!confirm(`Hapus kategori "${c.name}"?`)) return;
    setError("");
    try {
      await api.deleteCategory(c.id);
      if (filterCategory === c.id) setFilterCategory("");
      await loadCategories();
    } catch (err) {
      handleApiError(err);
    }
  }

  async function handleGenerateDescription() {
    if (!form.name.trim()) {
      setError("Isi nama produk terlebih dahulu sebelum membuat deskripsi AI.");
      return;
    }
    setError("");
    setAiDescLoading(true);
    try {
      const selectedCategory = categories.find((c) => c.id === form.categoryId);
      const res = await api.generateDescription({
        name: form.name.trim(),
        sku: form.sku.trim() || undefined,
        categoryName: selectedCategory?.name,
        price: form.price > 0 ? form.price : undefined,
      });
      setForm((prev) => ({ ...prev, description: res.description }));
    } catch (err) {
      handleApiError(err);
    } finally {
      setAiDescLoading(false);
    }
  }

  async function handleAnalyzeInventory() {
    setError("");
    setAiAnalyzeLoading(true);
    try {
      const res = await api.analyzeInventory();
      setAiAnalysis(res);
    } catch (err) {
      handleApiError(err);
    } finally {
      setAiAnalyzeLoading(false);
    }
  }

  async function askAi(questionText: string) {
    const trimmed = questionText.trim();
    if (!trimmed) return;
    setError("");
    setAiChatLoading(true);
    setChatHistory((prev) => [
      ...prev,
      { id: Date.now(), role: "user", text: trimmed },
    ]);
    setAiQuestion("");
    try {
      const res = await api.chatAi(trimmed);
      setChatHistory((prev) => [
        ...prev,
        { id: Date.now() + 1, role: "assistant", text: res.answer },
      ]);
    } catch (err) {
      handleApiError(err);
    } finally {
      setAiChatLoading(false);
    }
  }

  async function handleAiChatSubmit(e: FormEvent) {
    e.preventDefault();
    await askAi(aiQuestion);
  }

  if (!user) {
    return (
      <div className="container auth-container">
        <h1>Inventaris Toko</h1>

        {error && (
          <div className="error">
            {error}
            <button onClick={() => setError("")}>×</button>
          </div>
        )}

        <section className="card">
          <h2>{authMode === "login" ? "Masuk" : "Daftar Akun"}</h2>
          <form className="auth-form" onSubmit={handleAuthSubmit}>
            <label>
              Email
              <input
                type="email"
                required
                autoComplete="email"
                placeholder="admin@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <label>
              Password
              <input
                type="password"
                required
                minLength={authMode === "register" ? 8 : 1}
                autoComplete={
                  authMode === "register" ? "new-password" : "current-password"
                }
                placeholder={
                  authMode === "register" ? "Minimal 8 karakter" : "Password"
                }
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            <div className="row">
              <button type="submit" disabled={authLoading}>
                {authLoading
                  ? "Memproses..."
                  : authMode === "login"
                    ? "Masuk"
                    : "Daftar"}
              </button>
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  setAuthMode(authMode === "login" ? "register" : "login");
                  setError("");
                }}
              >
                {authMode === "login"
                  ? "Belum punya akun? Daftar"
                  : "Sudah punya akun? Masuk"}
              </button>
            </div>
          </form>
        </section>
      </div>
    );
  }

  return (
    <div className="container">
      <header className="topbar">
        <h1>Inventaris Toko</h1>
        <div className="row">
          <span className="user-email">{user.email}</span>
          <button
            type="button"
            className="secondary"
            onClick={() => handleLogout()}
          >
            Keluar
          </button>
        </div>
      </header>

      {error && (
        <div className="error">
          {error}
          <button onClick={() => setError("")}>×</button>
        </div>
      )}

      <section className="card">
        <h2>Kategori</h2>
        <form className="row" onSubmit={handleAddCategory}>
          <input
            placeholder="Nama kategori baru"
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value)}
          />
          <button type="submit">Tambah</button>
        </form>
        <div className="chips">
          {categories.map((c) => (
            <span className="chip" key={c.id}>
              {c.name} ({c._count?.products ?? 0})
              <button
                title="Hapus kategori"
                onClick={() => handleDeleteCategory(c)}
              >
                ×
              </button>
            </span>
          ))}
          {categories.length === 0 && <em>Belum ada kategori.</em>}
        </div>
      </section>

      <section className="card">
        <h2>{editingId ? "Edit Produk" : "Tambah Produk"}</h2>
        <form className="grid" onSubmit={handleSubmit}>
          <label>
            Nama
            <input
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </label>
          <label>
            SKU
            <input
              required
              value={form.sku}
              onChange={(e) => setForm({ ...form, sku: e.target.value })}
            />
          </label>
          <label>
            Kategori
            <select
              required
              value={form.categoryId}
              onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
            >
              <option value="">Pilih kategori</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Harga (Rp)
            <input
              type="number"
              min={0}
              value={form.price}
              onChange={(e) =>
                setForm({ ...form, price: Number(e.target.value) })
              }
            />
          </label>
          <label>
            Stok
            <input
              type="number"
              min={0}
              value={form.stock}
              onChange={(e) =>
                setForm({ ...form, stock: Number(e.target.value) })
              }
            />
          </label>
          <label>
            Batas stok menipis
            <input
              type="number"
              min={0}
              value={form.minStock}
              onChange={(e) =>
                setForm({ ...form, minStock: Number(e.target.value) })
              }
            />
          </label>
          <label className="full">
            <span className="label-row">
              <span>Deskripsi</span>
              <button
                type="button"
                className="secondary btn-compact"
                disabled={
                  aiDescLoading ||
                  !form.name.trim() ||
                  aiStatus?.configured === false
                }
                onClick={handleGenerateDescription}
              >
                {aiDescLoading ? "Membuat..." : "Buat Deskripsi dengan AI"}
              </button>
            </span>
            <input
              value={form.description}
              onChange={(e) =>
                setForm({ ...form, description: e.target.value })
              }
            />
          </label>
          <div className="full row">
            <button type="submit">
              {editingId ? "Simpan Perubahan" : "Tambah Produk"}
            </button>
            {editingId && (
              <button type="button" className="secondary" onClick={cancelEdit}>
                Batal
              </button>
            )}
          </div>
        </form>
      </section>

      <section className="card">
        <div className="ai-header">
          <div>
            <h2>Asisten AI Gemini</h2>
            <p className="muted">
              Analisis stok otomatis dan tanya jawab langsung berbasis data
              inventaris Anda.
            </p>
          </div>
          {aiStatus && (
            <span
              className={`status-pill ${aiStatus.configured ? "ok" : "warn"}`}
            >
              {aiStatus.configured
                ? `Aktif · ${aiStatus.model}`
                : "GEMINI_API_KEY belum diisi"}
            </span>
          )}
        </div>

        {aiStatus && !aiStatus.configured && (
          <div className="notice">
            Tambahkan <code>GEMINI_API_KEY</code> pada{" "}
            <code>inventaris-be/.env</code> lalu restart backend untuk
            mengaktifkan fitur Gemini AI.
          </div>
        )}

        <div className="ai-block">
          <div className="row">
            <button
              type="button"
              disabled={aiAnalyzeLoading || aiStatus?.configured === false}
              onClick={handleAnalyzeInventory}
            >
              {aiAnalyzeLoading
                ? "Menganalisis stok..."
                : "Analisis Stok dengan AI"}
            </button>
            {aiAnalysis && (
              <span className="muted">
                Diperbarui{" "}
                {new Date(aiAnalysis.generatedAt).toLocaleTimeString("id-ID")}
              </span>
            )}
          </div>

          {aiAnalysis && (
            <div className="ai-result">
              <div className="ai-stats">
                <span className="chip">
                  Produk: <strong>{aiAnalysis.stats.totalProducts}</strong>
                </span>
                <span className="chip">
                  Total Unit: <strong>{aiAnalysis.stats.totalUnits}</strong>
                </span>
                <span className="chip">
                  Nilai Aset:{" "}
                  <strong>
                    {rupiah.format(aiAnalysis.stats.totalInventoryValue)}
                  </strong>
                </span>
                <span className="chip">
                  Stok Menipis:{" "}
                  <strong>{aiAnalysis.stats.lowStockCount}</strong>
                </span>
              </div>

              <p className="ai-summary">{aiAnalysis.analysis.summary}</p>

              {aiAnalysis.analysis.restockPriorities.length > 0 && (
                <div className="ai-subsection">
                  <h3>Prioritas Restock</h3>
                  <table>
                    <thead>
                      <tr>
                        <th>Produk</th>
                        <th>SKU</th>
                        <th>Stok / Min</th>
                        <th>Saran Order</th>
                        <th>Alasan</th>
                      </tr>
                    </thead>
                    <tbody>
                      {aiAnalysis.analysis.restockPriorities.map((item) => (
                        <tr key={`${item.sku}-${item.name}`}>
                          <td>{item.name}</td>
                          <td>{item.sku}</td>
                          <td>
                            {item.currentStock} / {item.minStock}
                          </td>
                          <td>+{item.suggestedOrder}</td>
                          <td>{item.reason}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {aiAnalysis.analysis.recommendations.length > 0 && (
                <div className="ai-subsection">
                  <h3>Rekomendasi</h3>
                  <ul className="ai-list">
                    {aiAnalysis.analysis.recommendations.map((rec, idx) => (
                      <li key={idx}>{rec}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="ai-block">
          <h3>Tanya Asisten Inventaris</h3>
          <div className="chips">
            {quickPrompts.map((prompt) => (
              <button
                key={prompt}
                type="button"
                className="secondary btn-compact"
                disabled={aiChatLoading || aiStatus?.configured === false}
                onClick={() => askAi(prompt)}
              >
                {prompt}
              </button>
            ))}
          </div>

          <form className="row ai-chat-form" onSubmit={handleAiChatSubmit}>
            <input
              placeholder="Contoh: Produk apa yang paling mahal atau stoknya habis?"
              value={aiQuestion}
              disabled={aiChatLoading || aiStatus?.configured === false}
              onChange={(e) => setAiQuestion(e.target.value)}
            />
            <button
              type="submit"
              disabled={
                aiChatLoading ||
                !aiQuestion.trim() ||
                aiStatus?.configured === false
              }
            >
              {aiChatLoading ? "Mengirim..." : "Tanya AI"}
            </button>
          </form>

          {chatHistory.length > 0 && (
            <div className="chat-log">
              {chatHistory.map((msg) => (
                <div key={msg.id} className={`chat-bubble ${msg.role}`}>
                  <strong>
                    {msg.role === "user" ? "Anda" : "Gemini AI"}:
                  </strong>
                  <p>{msg.text}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="card">
        <h2>Daftar Produk</h2>
        <div className="row filters">
          <input
            placeholder="Cari nama produk..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value)}
          >
            <option value="">Semua kategori</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <label className="check">
            <input
              type="checkbox"
              checked={lowOnly}
              onChange={(e) => setLowOnly(e.target.checked)}
            />
            Stok menipis saja
          </label>
        </div>

        <table>
          <thead>
            <tr>
              <th>Nama</th>
              <th>SKU</th>
              <th>Kategori</th>
              <th>Harga</th>
              <th>Stok</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {products.map((p) => (
              <tr key={p.id}>
                <td>{p.name}</td>
                <td>{p.sku}</td>
                <td>{p.category.name}</td>
                <td>{rupiah.format(p.price)}</td>
                <td>
                  {p.stock}
                  {p.stock <= p.minStock && (
                    <span className="badge">Menipis</span>
                  )}
                </td>
                <td className="actions">
                  <button className="secondary" onClick={() => startEdit(p)}>
                    Edit
                  </button>
                  <button
                    className="danger"
                    onClick={() => handleDeleteProduct(p)}
                  >
                    Hapus
                  </button>
                </td>
              </tr>
            ))}
            {products.length === 0 && (
              <tr>
                <td colSpan={6}>
                  <em>Tidak ada produk.</em>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}

export default App;
