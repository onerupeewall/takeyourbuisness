import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = "https://muvypainpsimqooyicox.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im11dnlwYWlucHNpbXFvb3lpY294Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc5NDIwNTksImV4cCI6MjExMzUxODA1OX0.7l6Mdx24YQwvTW2Ftx5oR03utrKepGJL_Eky9TpgT7E";
const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

document.addEventListener("DOMContentLoaded", function () {

    const $ = id => document.getElementById(id);

    const homePage = $("homePage");
    const setupPage = $("setupPage");
    const dashboard = $("dashboard");
    const customerMenuView = $("customerMenuView");

    const step1 = $("step1");
    const step2 = $("step2");
    const step3 = $("step3");

    const TRIAL_DAYS = 7;
    const TRIAL_STORAGE_KEY = "venchor_trial_started_at";
    const AUTH_STORAGE_KEY = "venchor_auth_session";

    const urlParams = new URLSearchParams(window.location.search);
    const qrMenuBusinessId = (urlParams.get("menu") || "").trim();
    const isCustomerQrMode = Boolean(qrMenuBusinessId);

    let businessData = {};
    let currentBusinessId = isCustomerQrMode
        ? qrMenuBusinessId
        : (localStorage.getItem("venchor_business_id") || null);
    let trialStartedAt = Date.now();
    let recentActivities = [];
    let selectedRange = "7 Days";
    let menuItemsCache = [];

    const SIDEBAR_ITEMS = [
        ["▦", "Dashboard"],
        ["🍴", "Digital Menu"],
        ["🧾", "Orders"],
        ["▦", "Digital QR"],
        ["🏷", "Offer & Promotion"],
        ["★", "Customer Reviews"],
        ["📍", "Location"],
        ["🏢", "Branches"],
        ["🔗", "Social Media Links"],
        ["📈", "Restaurant Analytics"],
        ["⚙", "Settings"],
        ["💳", "Subscription Plan"],
        ["?", "Help & Support"]
    ];

    function escapeHTML(value) {
        return String(value ?? "").replace(/[&<>"']/g, char => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        })[char]);
    }

    function getSavedSession() {
        try {
            const raw = localStorage.getItem(AUTH_STORAGE_KEY);
            return raw ? JSON.parse(raw) : null;
        } catch (_err) {
            return null;
        }
    }

    function saveAuthSession(session) {
        localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
    }

    function clearAuthSession() {
        localStorage.removeItem(AUTH_STORAGE_KEY);
        localStorage.removeItem("venchor_business_id");
        currentBusinessId = null;
    }

    function ensureTopAuthButton() {
        if (isCustomerQrMode) {
            $("authActionBtn")?.remove();
            return;
        }

        let btn = $("authActionBtn");
        if (!btn) {
            btn = document.createElement("button");
            btn.id = "authActionBtn";
            btn.type = "button";
            btn.style.cssText = "position:fixed;top:14px;right:16px;z-index:9999;padding:8px 14px;border-radius:8px;border:1px solid #f5bd35;background:#18181b;color:#f5bd35;font-weight:600;cursor:pointer;";
            document.body.appendChild(btn);
        }

        const session = getSavedSession();
        if (session?.loggedIn) {
            btn.textContent = "Logout";
            btn.onclick = () => {
                clearAuthSession();
                if (dashboard) dashboard.hidden = true;
                if (setupPage) {
                    setupPage.hidden = true;
                    setupPage.classList.remove("active");
                }
                if (homePage) homePage.hidden = false;
                ensureTopAuthButton();
            };
        } else {
            btn.textContent = "Login";
            btn.onclick = () => {
                if (homePage) homePage.hidden = true;
                if (dashboard) dashboard.hidden = true;
                if (setupPage) {
                    setupPage.hidden = false;
                    setupPage.classList.add("active");
                }
                showStep(step3 || step1);
            };
        }
    }

    function loadTrialStart() {
        const saved = Number(localStorage.getItem(TRIAL_STORAGE_KEY));
        if (Number.isFinite(saved) && saved > 0) {
            trialStartedAt = saved;
        }
    }

    function startFreshTrial() {
        trialStartedAt = Date.now();
        localStorage.setItem(TRIAL_STORAGE_KEY, String(trialStartedAt));
    }

    function getTrialStatus() {
        const dayMs = 1000 * 60 * 60 * 24;
        const elapsedMs = Math.max(0, Date.now() - trialStartedAt);
        const remainingMs = Math.max(0, TRIAL_DAYS * dayMs - elapsedMs);
        const daysLeft = Math.ceil(remainingMs / dayMs);
        const pct = Math.max(0, Math.min(100, (remainingMs / (TRIAL_DAYS * dayMs)) * 100));

        let stateClass = "";
        let color = "#22c55e";
        let label = `${daysLeft} ${daysLeft === 1 ? "day" : "days"} left`;

        if (remainingMs === 0) {
            stateClass = "is-expired";
            color = "#ef4444";
            label = "Trial ended";
        } else if (daysLeft <= 2) {
            stateClass = "is-warning";
            color = "#f59e0b";
        }

        return { daysLeft, pct, stateClass, color, label };
    }

    function addActivity(text) {
        const time = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        recentActivities.unshift({ time, text });
        recentActivities = recentActivities.slice(0, 6);
    }

    function showStep(step) {
        [step1, step2, step3].forEach(s => { if (s) s.hidden = true; });
        if (step) step.hidden = false;
        window.scrollTo(0, 0);
    }

    async function syncBusinessToSupabase() {
        if (isCustomerQrMode) return currentBusinessId;
        try {
            const { data: authData } = await supabase.auth.getSession();
            const user = authData?.session?.user || null;

            const payload = {
                name: businessData.name || "Restaurant",
                tagline: businessData.shopDetails || "",
                theme_color: "#f5bd35",
                trial_ends_at: new Date(trialStartedAt + TRIAL_DAYS * 86400000).toISOString()
            };
            if (user) payload.owner_id = user.id;

            if (currentBusinessId) {
                const { data, error } = await supabase
                    .from("businesses")
                    .update(payload)
                    .eq("id", currentBusinessId)
                    .select()
                    .maybeSingle();
                if (!error && data) {
                    currentBusinessId = data.id;
                    localStorage.setItem("venchor_business_id", currentBusinessId);
                    return currentBusinessId;
                }
            }

            const { data, error } = await supabase
                .from("businesses")
                .insert(payload)
                .select()
                .single();

            if (!error && data) {
                currentBusinessId = data.id;
                localStorage.setItem("venchor_business_id", currentBusinessId);
                return currentBusinessId;
            }
        } catch (err) {
            console.warn("Business sync failed:", err);
        }
        return currentBusinessId;
    }

    async function loadMenuItemsFromSupabase() {
        if (!currentBusinessId) {
            menuItemsCache = [];
            return;
        }
        const { data, error } = await supabase
            .from("menu_items")
            .select("*")
            .eq("business_id", currentBusinessId)
            .order("created_at", { ascending: false });

        if (!error && Array.isArray(data)) {
            menuItemsCache = data;
        }
    }

    async function uploadMenuFileToBucket(file) {
        if (isCustomerQrMode) throw new Error("Read-only mode");
        const bizKey = currentBusinessId || "draft";
        const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
        const path = `${bizKey}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;

        const { error } = await supabase.storage
            .from("menu-uploads")
            .upload(path, file, { cacheControl: "3600", upsert: true });
        if (error) throw error;

        const { data } = supabase.storage.from("menu-uploads").getPublicUrl(path);
        return data.publicUrl;
    }

    function getPermanentMenuQrUrl() {
        const url = new URL(window.location.href);
        url.search = "";
        url.hash = "";
        if (currentBusinessId) {
            url.searchParams.set("menu", currentBusinessId);
        }
        return url.toString();
    }

    function groupAndFilterMenuItems({ query = "", category = "ALL", diet = "ALL" }) {
        const q = query.trim().toLowerCase();
        const filtered = menuItemsCache.filter(item => {
            const cat = (item.category || "Main Menu").trim();
            const dietType = item.diet_type || "Veg";
            const name = (item.name || "").toLowerCase();
            const desc = (item.description || "").toLowerCase();

            if (category !== "ALL" && cat !== category) return false;
            if (diet !== "ALL" && dietType !== diet) return false;
            if (q && !name.includes(q) && !desc.includes(q) && !cat.toLowerCase().includes(q)) return false;
            return true;
        });

        const grouped = new Map();
        for (const item of filtered) {
            const cat = (item.category || "Main Menu").trim();
            if (!grouped.has(cat)) grouped.set(cat, []);
            grouped.get(cat).push(item);
        }
        return { total: filtered.length, grouped };
    }

    function syncCategorySelect(selectEl, currentValue = "ALL") {
        if (!selectEl) return;
        const categories = [...new Set(menuItemsCache.map(i => (i.category || "Main Menu").trim()))].sort();
        selectEl.innerHTML = `<option value="ALL">All Categories</option>` +
            categories.map(c => `<option value="${escapeHTML(c)}">${escapeHTML(c)}</option>`).join("");
        selectEl.value = categories.includes(currentValue) ? currentValue : "ALL";
    }

    function renderMenuCatalogHtml({ query = "", category = "ALL", diet = "ALL", allowDelete = false }) {
        const { total, grouped } = groupAndFilterMenuItems({ query, category, diet });
        if (!total) {
            return `<div class="tool-card" style="margin-top:14px;color:#a1a1aa;">Abhi koi menu item nahi mila.</div>`;
        }

        return [...grouped.entries()].map(([catName, items]) => {
            const cards = items.map(item => {
                const dietType = item.diet_type || "Veg";
                const priceNum = Number(item.price || 0);
                const imgHtml = item.image_url
                    ? `<img class="dish-thumb" src="${escapeHTML(item.image_url)}" alt="${escapeHTML(item.name || "Dish")}" loading="lazy">`
                    : "";

                // Customer QR mode mein delete/edit bilkul render nahi hoga
                const deleteBtn = (allowDelete && !isCustomerQrMode)
                    ? `<div style="margin-top:8px;"><button type="button" class="tool-button danger" data-delete-menu-id="${escapeHTML(item.id)}">Delete</button></div>`
                    : "";

                return `
                    <div class="dish-card">
                        <div style="flex:1;min-width:0;">
                            <div class="dish-title">
                                <span class="diet-dot diet-${escapeHTML(dietType)}"></span>
                                <span>${escapeHTML(item.name || "Dish")}</span>
                            </div>
                            ${item.description ? `<div class="dish-desc">${escapeHTML(item.description)}</div>` : ""}
                            <div class="dish-price">₹${escapeHTML(priceNum.toFixed(0))}</div>
                            ${deleteBtn}
                        </div>
                        ${imgHtml}
                    </div>
                `;
            }).join("");

            return `
                <section class="menu-category-block">
                    <h4 class="menu-category-title">${escapeHTML(catName)} (${items.length})</h4>
                    <div class="menu-cards-grid">${cards}</div>
                </section>
            `;
        }).join("");
    }

    async function initCustomerReadOnlyMenu() {
        homePage && (homePage.hidden = true);
        setupPage && (setupPage.hidden = true);
        dashboard && (dashboard.hidden = true);
        if (!customerMenuView) return;
        customerMenuView.hidden = false;

        const { data: biz } = await supabase
            .from("businesses")
            .select("name, tagline")
            .eq("id", qrMenuBusinessId)
            .maybeSingle();

        if ($("customerBizName")) {
            $("customerBizName").textContent = biz?.name || "Digital Menu";
        }
        if ($("customerBizMeta")) {
            $("customerBizMeta").textContent = biz?.tagline || "Permanent QR Menu · Read-Only";
        }

        await loadMenuItemsFromSupabase();
        const searchEl = $("customerSearchInput");
        const catEl = $("customerCategoryFilter");
        const dietEl = $("customerDietFilter");
        const catalogEl = $("customerMenuCatalog");

        syncCategorySelect(catEl, "ALL");

        const repaint = () => {
            if (!catalogEl) return;
            catalogEl.innerHTML = renderMenuCatalogHtml({
                query: searchEl?.value || "",
                category: catEl?.value || "ALL",
                diet: dietEl?.value || "ALL",
                allowDelete: false
            });
        };

        searchEl?.addEventListener("input", repaint);
        catEl?.addEventListener("change", repaint);
        dietEl?.addEventListener("change", repaint);
        repaint();
    }

    $("createBusiness")?.addEventListener("click", () => {
        if (isCustomerQrMode) return;
        homePage.hidden = true;
        setupPage.hidden = false;
        setupPage.classList.add("active");
        showStep(step1);
    });

    $("homeBack")?.addEventListener("click", () => {
        setupPage.hidden = true;
        setupPage.classList.remove("active");
        homePage.hidden = false;
    });

    $("businessForm")?.addEventListener("submit", e => {
        e.preventDefault();
        businessData.owner = $("ownerName").value.trim();
        businessData.name = $("businessName").value.trim();
        businessData.category = $("businessCategory").value;
        showStep(step2);
    });

    $("stepBack")?.addEventListener("click", () => showStep(step1));

    $("detailsForm")?.addEventListener("submit", e => {
        e.preventDefault();
        businessData.shopDetails = $("shopDetails").value.trim();
        businessData.opening = $("openingTime").value;
        businessData.closing = $("closingTime").value;
        businessData.description = $("businessDescription").value.trim();
        businessData.location = $("businessLocation").value.trim();
        showStep(step3);
    });

    $("verifyBack")?.addEventListener("click", () => showStep(step2));

    document.querySelectorAll(".show-button").forEach(button => {
        button.addEventListener("click", () => {
            const input = $(button.dataset.toggle);
            if (!input) return;
            input.type = input.type === "password" ? "text" : "password";
            button.textContent = input.type === "password" ? "Show" : "Hide";
        });
    });

    $("mobileForm")?.addEventListener("submit", e => {
        e.preventDefault();
        const mobile = $("mobileNumber").value.trim();
        if (!/^[0-9]{10}$/.test(mobile)) {
            alert("Enter valid 10 digit mobile number.");
            return;
        }
        $("otpSection").hidden = false;
        $("otpMessage").textContent = "Demo OTP: 123456";
    });

    $("verifyOTP")?.addEventListener("click", async () => {
        if ($("otpInput").value.trim() !== "123456") {
            $("otpMessage").textContent = "Incorrect OTP. Try again.";
            return;
        }
        startFreshTrial();
        recentActivities = [];
        addActivity(`Business profile created for ${businessData.name}`);
        addActivity("7 Days Free Plan activated");
        saveAuthSession({
            loggedIn: true,
            mobile: $("mobileNumber")?.value.trim() || "",
            owner: businessData.owner || "",
            businessName: businessData.name || "",
            category: businessData.category || "Restaurant",
            location: businessData.location || "",
            savedAt: Date.now()
        });
        await syncBusinessToSupabase();
        createDashboard();
    });

    function navigateToSection(sectionName) {
        if (isCustomerQrMode) return;
        const navButtons = Array.from(document.querySelectorAll("#dashboardNav .nav-item"));
        navButtons.forEach(btn => {
            btn.classList.toggle("active", btn.dataset.section === sectionName);
        });
        $("sidebar")?.classList.remove("open");

        if (sectionName === "Dashboard") {
            showDashboardOverview();
        } else {
            showOrdinarySection(sectionName);
        }
    }

    function ensureSidebarFooter() {
        const sidebar = $("sidebar");
        if (!sidebar || sidebar.querySelector(".sidebar-plan-card")) return;
        const card = document.createElement("div");
        card.className = "sidebar-plan-card";
        card.innerHTML = `
            <div style="font-size:22px;color:#f5bd35;margin-bottom:6px;">♛</div>
            <strong>7-Day Free Trial</strong>
            <p>Supabase connected</p>
            <button type="button" class="sidebar-plan-btn" data-jump="Subscription Plan">Manage Plan →</button>
        `;
        card.querySelector("[data-jump]")?.addEventListener("click", () => navigateToSection("Subscription Plan"));
        sidebar.appendChild(card);
    }

    function createDashboard() {
        if (isCustomerQrMode) return;
        const brandEl = $("dashBusinessName");
        if (brandEl) {
            brandEl.innerHTML = `VENCHOR <span class="dash-brand-pill">${escapeHTML(businessData.name || "RESTAURANT")}</span>`;
        }

        const sidebarBrand = document.querySelector(".sidebar-brand");
        if (sidebarBrand) {
            sidebarBrand.innerHTML = `
                <div class="brand-icon">V</div>
                <div class="sidebar-wordmark">VENCHOR</div>
                <div class="sidebar-sub">Digital Menu &amp; More</div>
            `;
        }

        const nav = $("dashboardNav");
        nav.innerHTML = "";
        SIDEBAR_ITEMS.forEach(([iconText, labelText], idx) => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "nav-item" + (idx === 0 ? " active" : "");
            btn.dataset.section = labelText;
            btn.innerHTML = `<span class="nav-icon">${iconText}</span><span>${escapeHTML(labelText)}</span>`;
            btn.addEventListener("click", () => navigateToSection(labelText));
            nav.appendChild(btn);
        });

        ensureSidebarFooter();

        setupPage.hidden = true;
        setupPage.classList.remove("active");
        homePage.hidden = true;
        dashboard.hidden = false;
        showDashboardOverview();
        ensureTopAuthButton();
    }
    function showDashboardOverview() {
        if ($("dashboardCover")) $("dashboardCover").style.display = "none";
        if ($("dashboardInfo")) $("dashboardInfo").style.display = "block";

        const trial = getTrialStatus();
        const owner = businessData.owner || "Owner Name";
        const restName = businessData.name || "Restaurant Name";
        const initials = owner.trim().slice(0, 2).toUpperCase() || "OW";
        const logoText = restName.trim().slice(0, 2).toUpperCase() || "VC";
        const locationText = businessData.location || "Location not set";

        $("businessStatus").textContent = "● Active";
        $("panelTitle").textContent = `Welcome to ${owner}`;
        $("panelDescription").textContent = `Here's how ${restName} is set up today.`;

        const panel = $("dashboardPanel");
        panel.innerHTML = `
            <div class="dash-header-row">
                <div>
                    <h2>Welcome to ${escapeHTML(owner)} 👋</h2>
                    <p>Here's how ${escapeHTML(restName)} looks in VENCHOR.</p>
                </div>
                <div class="dash-owner-chip">
                    <span class="dash-avatar">${escapeHTML(initials)}</span>
                    <span>${escapeHTML(owner)}</span>
                </div>
            </div>

            <div class="trial-green-bar ${trial.stateClass}" style="--trial-pct:${trial.pct.toFixed(1)}%;--trial-color:${trial.color};">
                <div class="trial-bar-left">
                    <span class="trial-dot"></span>
                    <span>7 Days Free Plan</span>
                    <span style="opacity:.75;font-weight:500;">· Auto-updates with days</span>
                </div>
                <div class="trial-bar-meta">
                    <span>${Math.round(trial.pct)}% remaining</span>
                    <span class="trial-green-badge">${escapeHTML(trial.label)}</span>
                </div>
            </div>

            <div class="dash-banner-card">
                <div class="dash-banner-main">
                    <div class="dash-logo-box">${escapeHTML(logoText)}</div>
                    <div>
                        <div class="dash-banner-title">
                            <span>${escapeHTML(restName)}</span>
                            <span class="verified-badge">✓</span>
                        </div>
                        <div class="dash-banner-sub">📍 ${escapeHTML(locationText)} · ${escapeHTML(businessData.category || "Restaurant")}</div>
                        <div class="dash-banner-sub" style="color:#f5bd35;">★ Business ID: ${escapeHTML(currentBusinessId || "Pending sync")}</div>
                    </div>
                </div>
                <div class="dash-divider"></div>
                <div class="dash-sub-box">
                    <div class="dash-sub-label">♛ Free Trial Plan</div>
                    <span class="dash-pill-gold">${escapeHTML(trial.label)}</span>
                    <div class="dash-banner-sub">Trial Active</div>
                </div>
                <div class="dash-divider"></div>
                <div class="dash-status-box">
                    <div class="dash-banner-sub">● Business Status</div>
                    <div class="dash-status-text">Active</div>
                </div>
            </div>

            <div class="dash-kpi-grid">
                <div class="kpi-card">
                    <div class="kpi-top"><div class="kpi-icon">🍴</div><div class="kpi-label">Saved Menu Items</div></div>
                    <div class="kpi-value">${menuItemsCache.length}</div>
                    <div class="kpi-sub">Supabase menu_items</div>
                </div>
                <div class="kpi-card">
                    <div class="kpi-top"><div class="kpi-icon">▦</div><div class="kpi-label">Permanent QR</div></div>
                    <div class="kpi-value">${currentBusinessId ? "READY" : "SYNC"}</div>
                    <div class="kpi-sub">Digital QR tab</div>
                </div>
                <div class="kpi-card">
                    <div class="kpi-top"><div class="kpi-icon">★</div><div class="kpi-label">Total Customer Reviews</div></div>
                    <div class="kpi-value">—</div>
                    <div class="kpi-sub">Pending</div>
                </div>
                <div class="kpi-card">
                    <div class="kpi-top"><div class="kpi-icon">☆</div><div class="kpi-label">Average Rating</div></div>
                    <div class="kpi-value">—</div>
                    <div class="kpi-sub">Pending</div>
                </div>
            </div>

            <div class="dash-mid-grid">
                <div class="panel-card">
                    <div class="panel-head">
                        <h3>📈 Performance Overview</h3>
                        <div class="range-pills">
                            ${["7 Days", "30 Days", "90 Days"].map(r => `
                                <button type="button" class="range-pill ${selectedRange === r ? "active" : ""}" data-range="${r}">${r}</button>
                            `).join("")}
                        </div>
                    </div>
                    <div class="chart-placeholder">
                        Views &amp; QR Scans chart (${escapeHTML(selectedRange)}) — live analytics soon.
                    </div>
                </div>

                <div class="panel-card">
                    <div class="panel-head"><h3>🕒 Recent Activities</h3></div>
                    <ul class="activity-list">
                        ${recentActivities.map(act => `
                            <li class="activity-item">
                                <span class="activity-dot"></span>
                                <span class="activity-time">${escapeHTML(act.time)}</span>
                                <span>${escapeHTML(act.text)}</span>
                            </li>
                        `).join("")}
                    </ul>
                </div>
            </div>

            <div class="panel-card">
                <div class="panel-head"><h3>⚡ Quick Access</h3></div>
                <div class="quick-grid">
                    <button type="button" class="quick-btn" data-jump="Digital Menu"><span>🍴</span><span>Digital Menu</span></button>
                    <button type="button" class="quick-btn" data-jump="Orders"><span>🧾</span><span>Orders</span></button>
                    <button type="button" class="quick-btn" data-jump="Digital QR"><span>▦</span><span>Digital QR</span></button>
                    <button type="button" class="quick-btn" data-jump="Customer Reviews"><span>★</span><span>Reviews</span></button>
                    <button type="button" class="quick-btn" data-jump="Settings"><span>⚙</span><span>Settings</span></button>
                    <button type="button" class="quick-btn" data-jump="Help & Support"><span>?</span><span>Support</span></button>
                </div>
            </div>
        `;

        panel.querySelectorAll("[data-jump]").forEach(btn => {
            btn.addEventListener("click", () => navigateToSection(btn.dataset.jump));
        });

        panel.querySelectorAll("[data-range]").forEach(btn => {
            btn.addEventListener("click", () => {
                selectedRange = btn.dataset.range;
                showDashboardOverview();
            });
        });
    }

    async function showOrdinarySection(name) {
        if ($("dashboardCover")) $("dashboardCover").style.display = "none";
        if ($("dashboardInfo")) $("dashboardInfo").style.display = "block";

        $("businessStatus").textContent = "● Active";
        $("panelTitle").textContent = name;
        $("panelDescription").textContent = `Manage ${name} for ${businessData.name || "your business"}.`;

        const panel = $("dashboardPanel");

        if (name === "Digital Menu") {
            await loadMenuItemsFromSupabase();
            panel.innerHTML = `
                <div class="tool-card">
                    <h3>Add Menu Item (Manual · Swiggy/Zomato Style)</h3>
                    <p style="color:#a1a1aa;margin-top:6px;">Chahe 1 item ho ya 1000, yahan save hote hi aapke permanent QR menu mein update ho jayega.</p>

                    <form id="manualMenuForm" class="menu-form-grid">
                        <input type="text" id="menuCategory" class="tool-input" placeholder="Category (e.g. Burgers, Biryani)" required>
                        <input type="text" id="menuDishName" class="tool-input" placeholder="Dish Name (e.g. Paneer Burger)" required>
                        <select id="menuDiet" class="tool-input">
                            <option value="Veg">Veg</option>
                            <option value="Non-Veg">Non-Veg</option>
                            <option value="Egg">Egg</option>
                        </select>
                        <input type="number" id="menuPrice" class="tool-input" placeholder="Price in ₹ (e.g. 149)" min="0" step="1" required>
                        <input type="text" id="menuDesc" class="tool-input menu-form-full" placeholder="Short description (optional)">
                        <input type="file" id="menuImageFile" class="tool-file menu-form-full" accept="image/*">
                        <div class="tool-actions menu-form-full">
                            <button type="submit" class="tool-button" id="saveMenuItemBtn">Save Menu Item</button>
                            <button type="button" class="tool-button secondary" id="openQrPreviewBtn">Preview Customer QR Menu</button>
                            <button type="button" class="tool-button secondary" data-jump="Dashboard">Back to Dashboard</button>
                        </div>
                    </form>

                    <div id="menuToolStatus" class="tool-status">Ready.</div>

                    <div class="menu-filter-bar">
                        <input type="search" id="ownerMenuSearch" class="tool-input" placeholder="Search saved dishes...">
                        <select id="ownerCategoryFilter" class="tool-input">
                            <option value="ALL">All Categories</option>
                        </select>
                        <select id="ownerDietFilter" class="tool-input">
                            <option value="ALL">All Diet</option>
                            <option value="Veg">Veg</option>
                            <option value="Non-Veg">Non-Veg</option>
                            <option value="Egg">Egg</option>
                        </select>
                    </div>

                    <div id="ownerMenuCatalog"></div>
                </div>
            `;

            panel.querySelector("[data-jump]")?.addEventListener("click", () => navigateToSection("Dashboard"));

            const setMenuStatus = (msg, type = "") => {
                const el = $("menuToolStatus");
                if (!el) return;
                el.textContent = msg;
                el.className = `tool-status ${type}`.trim();
            };

            const searchEl = $("ownerMenuSearch");
            const catEl = $("ownerCategoryFilter");
            const dietEl = $("ownerDietFilter");
            const catalogEl = $("ownerMenuCatalog");

            const repaintOwnerMenu = () => {
                syncCategorySelect(catEl, catEl?.value || "ALL");
                if (!catalogEl) return;
                catalogEl.innerHTML = renderMenuCatalogHtml({
                    query: searchEl?.value || "",
                    category: catEl?.value || "ALL",
                    diet: dietEl?.value || "ALL",
                    allowDelete: true
                });
            };

            searchEl?.addEventListener("input", repaintOwnerMenu);
            catEl?.addEventListener("change", repaintOwnerMenu);
            dietEl?.addEventListener("change", repaintOwnerMenu);

            $("openQrPreviewBtn")?.addEventListener("click", async () => {
                const bizId = currentBusinessId || await syncBusinessToSupabase();
                if (!bizId) return setMenuStatus("Pehle business sync karo.", "err");
                window.open(getPermanentMenuQrUrl(), "_blank", "noopener");
            });

            $("manualMenuForm")?.addEventListener("submit", async e => {
                e.preventDefault();
                const btn = $("saveMenuItemBtn");
                const category = $("menuCategory")?.value.trim() || "";
                const name = $("menuDishName")?.value.trim() || "";
                const diet_type = $("menuDiet")?.value || "Veg";
                const price = Number($("menuPrice")?.value || 0);
                const description = $("menuDesc")?.value.trim() || "";
                const file = $("menuImageFile")?.files?.[0] || null;

                if (!category || !name) {
                    return setMenuStatus("Category aur dish name dono bharo.", "err");
                }

                try {
                    btn.disabled = true;
                    const bizId = currentBusinessId || await syncBusinessToSupabase();
                    if (!bizId) throw new Error("Business ID nahi mila.");

                    setMenuStatus("Photo upload ho rahi hai (agar select ki hai)...");
                    let image_url = "";
                    if (file) {
                        image_url = await uploadMenuFileToBucket(file);
                    }

                    setMenuStatus("Menu item save ho raha hai...");
                    const { error } = await supabase.from("menu_items").insert({
                        business_id: bizId,
                        category,
                        name,
                        price,
                        diet_type,
                        description,
                        image_url,
                        is_available: true
                    });
                    if (error) throw error;

                    e.target.reset();
                    await loadMenuItemsFromSupabase();
                    repaintOwnerMenu();
                    addActivity(`Added dish: ${name} (₹${price})`);
                    setMenuStatus(`Saved "${name}". Permanent QR menu updated.`, "ok");
                } catch (err) {
                    setMenuStatus("Save error: " + (err.message || String(err)), "err");
                } finally {
                    btn.disabled = false;
                }
            });

            catalogEl?.addEventListener("click", async e => {
                const delBtn = e.target.closest("[data-delete-menu-id]");
                if (!delBtn) return;
                const itemId = delBtn.getAttribute("data-delete-menu-id");
                if (!itemId || !currentBusinessId) return;

                try {
                    delBtn.disabled = true;
                    const { error } = await supabase
                        .from("menu_items")
                        .delete()
                        .eq("id", itemId)
                        .eq("business_id", currentBusinessId);
                    if (error) throw error;

                    await loadMenuItemsFromSupabase();
                    repaintOwnerMenu();
                    addActivity("Deleted a menu item");
                    setMenuStatus("Menu item delete ho gaya.", "ok");
                } catch (err) {
                    setMenuStatus("Delete error: " + (err.message || String(err)), "err");
                    delBtn.disabled = false;
                }
            });

            repaintOwnerMenu();
            return;
        }

        if (name === "Digital QR") {
            panel.innerHTML = `
                <div class="tool-card">
                    <h3>Permanent Digital Menu QR</h3>
                    <p style="color:#a1a1aa;margin-top:6px;">Yeh QR permanent hai — chahe 1 item ho ya 1000, customer isi QR se read-only menu dekhenge (no edit/delete).</p>
                    <div class="tool-actions">
                        <button type="button" class="tool-button" id="generateQrBtn">Show Permanent QR</button>
                        <button type="button" class="tool-button secondary" id="copyQrBtn">Copy Link</button>
                        <button type="button" class="tool-button secondary" data-jump="Dashboard">Back to Dashboard</button>
                    </div>
                    <div id="qrLinkText" class="tool-status">Business ID: ${escapeHTML(currentBusinessId || "Not synced yet")}</div>
                    <div id="qrCanvasBox" class="qr-preview-box" hidden></div>
                </div>
            `;

            panel.querySelector("[data-jump]")?.addEventListener("click", () => navigateToSection("Dashboard"));

            const renderQr = async () => {
                if (!currentBusinessId) await syncBusinessToSupabase();
                const qrUrl = getPermanentMenuQrUrl();
                const box = $("qrCanvasBox");
                box.hidden = false;
                box.innerHTML = "";
                if (typeof window.QRCode === "function") {
                    new window.QRCode(box, { text: qrUrl, width: 210, height: 210 });
                }
                $("qrLinkText").textContent = `Permanent QR Link: ${qrUrl}`;
                $("qrLinkText").className = "tool-status ok";
                return qrUrl;
            };

            $("generateQrBtn")?.addEventListener("click", async () => {
                await renderQr();
                addActivity("Opened permanent menu QR");
            });

            $("copyQrBtn")?.addEventListener("click", async () => {
                const qrUrl = await renderQr();
                try {
                    await navigator.clipboard.writeText(qrUrl);
                    $("qrLinkText").textContent = `Copied: ${qrUrl}`;
                } catch {
                    $("qrLinkText").textContent = `Copy manually: ${qrUrl}`;
                }
            });

            await renderQr();
            return;
        }

        panel.innerHTML = `
            <div class="tool-card">
                <h3>${escapeHTML(name)}</h3>
                <p style="color:#a1a1aa;margin-top:8px;">Frontend section ready — abhi iska interactive UI build karna baaki hai.</p>
                <div class="tool-actions">
                    <button type="button" class="tool-button" data-jump="Dashboard">Back to Dashboard</button>
                </div>
            </div>
        `;
        panel.querySelector("[data-jump]")?.addEventListener("click", () => navigateToSection("Dashboard"));
    }

    $("menuToggle")?.addEventListener("click", () => {
        $("sidebar")?.classList.toggle("open");
    });

    loadTrialStart();

    if (isCustomerQrMode) {
        initCustomerReadOnlyMenu();
        return;
    }

    const existingSession = getSavedSession();
    if (existingSession?.loggedIn) {
        businessData.owner = businessData.owner || existingSession.owner || "";
        businessData.name = businessData.name || existingSession.businessName || "";
        businessData.category = businessData.category || existingSession.category || "Restaurant";
        businessData.location = businessData.location || existingSession.location || "";
        addActivity("Restored saved demo session");
        loadMenuItemsFromSupabase().finally(() => createDashboard());
    } else {
        ensureTopAuthButton();
    }
});