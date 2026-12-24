import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = "https://muvypainpsimqooyicox.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im11dnlwYWlucHNpbXFvb3lpY294Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc5NDIwNTksImV4cCI6MjExMzUxODA1OX0.7l6Mdx24YQwvTW2Ftx5oR03utrKepGJL_Eky9TpgT7E";
const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

document.addEventListener("DOMContentLoaded", function () {

    const $ = id => document.getElementById(id);

    const homePage = $("homePage");
    const setupPage = $("setupPage");
    const dashboard = $("dashboard");

    const step1 = $("step1");
    const step2 = $("step2");
    const step3 = $("step3");

    const TRIAL_DAYS = 7;
    const TRIAL_STORAGE_KEY = "venchor_trial_started_at";
    const AUTH_STORAGE_KEY = "venchor_auth_session";

    let businessData = {};
    let currentBusinessId = localStorage.getItem("venchor_business_id") || null;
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
        let btn = document.getElementById("authActionBtn");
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
        if (!currentBusinessId) return;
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
        const bizKey = currentBusinessId || "draft";
        const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
        const path = `${bizKey}/${Date.now()}.${ext}`;

        const { error } = await supabase.storage
            .from("menu-uploads")
            .upload(path, file, { upsert: true });
        if (error) throw error;

        const { data } = supabase.storage.from("menu-uploads").getPublicUrl(path);
        return data.publicUrl;
    }

    function getCustomerQrUrl(tableNumber = "1") {
        const url = new URL("./menu.html", window.location.href);
        if (currentBusinessId) url.searchParams.set("b", currentBusinessId);
        url.searchParams.set("table", String(tableNumber || "1").trim());
        return url.toString();
    }

    $("createBusiness")?.addEventListener("click", () => {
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
                    <div class="kpi-top"><div class="kpi-icon">▦</div><div class="kpi-label">QR Ready</div></div>
                    <div class="kpi-value">${currentBusinessId ? "YES" : "NO"}</div>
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

    function renderMenuTableHtml() {
        if (!menuItemsCache.length) {
            return `<tr><td colspan="4" style="color:#a1a1aa;">Abhi koi menu item save nahi hua.</td></tr>`;
        }
        return menuItemsCache.map(item => `
            <tr>
                <td>${escapeHTML(item.category || "Main Menu")}</td>
                <td>${escapeHTML(item.name || "Dish")}</td>
                <td>${escapeHTML(item.diet_type || "Veg")}</td>
                <td>₹${escapeHTML(Number(item.price || 0).toFixed(0))}</td>
            </tr>
        `).join("");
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
                    <h3>Upload Menu &amp; AI Scan</h3>
                    <p style="color:#a1a1aa;margin-top:6px;">Bucket: <code>menu-uploads</code> · Edge Function: <code>scan-menu</code></p>
                    <input type="file" id="menuUploadInput" class="tool-file" accept="image/*,application/pdf">
                    <div class="tool-actions">
                        <button type="button" class="tool-button" id="uploadOnlyBtn">Upload File</button>
                        <button type="button" class="tool-button" id="aiScanBtn">✨ AI Scan &amp; Save Menu</button>
                        <button type="button" class="tool-button secondary" data-jump="Dashboard">Back to Dashboard</button>
                    </div>
                    <div id="menuToolStatus" class="tool-status">Ready.</div>
                    <table class="menu-table">
                        <thead>
                            <tr><th>Category</th><th>Dish</th><th>Diet</th><th>Price</th></tr>
                        </thead>
                        <tbody id="menuItemsTbody">${renderMenuTableHtml()}</tbody>
                    </table>
                </div>
            `;

            panel.querySelector("[data-jump]")?.addEventListener("click", () => navigateToSection("Dashboard"));

            const setMenuStatus = (msg, type = "") => {
                const el = $("menuToolStatus");
                if (!el) return;
                el.textContent = msg;
                el.className = `tool-status ${type}`.trim();
            };

            $("uploadOnlyBtn")?.addEventListener("click", async () => {
                const file = $("menuUploadInput")?.files?.[0];
                if (!file) return setMenuStatus("Pehle menu photo ya PDF select karo.", "err");
                try {
                    const bizId = currentBusinessId || await syncBusinessToSupabase();
                    if (!bizId) throw new Error("Business ID nahi mila.");
                    setMenuStatus("File upload ho rahi hai...");
                    const url = await uploadMenuFileToBucket(file);
                    await supabase.from("businesses").update({ menu_file_url: url }).eq("id", bizId);
                    addActivity("Menu file uploaded to Supabase");
                    setMenuStatus(`Uploaded: ${url}`, "ok");
                } catch (err) {
                    setMenuStatus("Upload error: " + (err.message || String(err)), "err");
                }
            });

            $("aiScanBtn")?.addEventListener("click", async () => {
                const file = $("menuUploadInput")?.files?.[0];
                if (!file) return setMenuStatus("Pehle menu photo ya PDF select karo.", "err");
                const btn = $("aiScanBtn");
                try {
                    btn.disabled = true;
                    const bizId = currentBusinessId || await syncBusinessToSupabase();
                    if (!bizId) throw new Error("Business ID nahi mila.");

                    setMenuStatus("1/3 Menu upload ho raha hai...");
                    const fileUrl = await uploadMenuFileToBucket(file);
                    await supabase.from("businesses").update({ menu_file_url: fileUrl }).eq("id", bizId);

                    setMenuStatus("2/3 Gemini AI scan kar raha hai...");
                    const { data: scanned, error: fnErr } = await supabase.functions.invoke("scan-menu", {
                        body: { fileUrl }
                    });
                    if (fnErr) throw fnErr;

                    const items = Array.isArray(scanned?.items) ? scanned.items : [];
                    if (!items.length) throw new Error("AI ne koi menu items nahi nikale.");

                    setMenuStatus(`3/3 ${items.length} items save ho rahe hain...`);
                    const rows = items.map(it => ({
                        business_id: bizId,
                        category: it.category || "Main Menu",
                        name: it.name || "Dish",
                        price: Number(it.price) || 0,
                        diet_type: it.diet_type || "Veg",
                        description: it.description || "",
                        is_available: true
                    }));

                    const { error: insErr } = await supabase.from("menu_items").insert(rows);
                    if (insErr) throw insErr;

                    await loadMenuItemsFromSupabase();
                    $("menuItemsTbody").innerHTML = renderMenuTableHtml();
                    addActivity(`AI scanned & saved ${rows.length} menu items`);
                    setMenuStatus(`Done! ${rows.length} items saved.`, "ok");
                } catch (err) {
                    setMenuStatus("AI scan error: " + (err.message || String(err)), "err");
                } finally {
                    btn.disabled = false;
                }
            });
            return;
        }

        if (name === "Digital QR") {
            panel.innerHTML = `
                <div class="tool-card">
                    <h3>Digital QR Code Generator</h3>
                    <p style="color:#a1a1aa;margin-top:6px;">Table number daalo aur customer ordering QR generate karo.</p>
                    <input type="text" id="qrTableInput" class="tool-input" value="1" placeholder="Table number (e.g. 1, VIP-2)">
                    <div class="tool-actions">
                        <button type="button" class="tool-button" id="generateQrBtn">Generate QR Code</button>
                        <button type="button" class="tool-button secondary" data-jump="Dashboard">Back to Dashboard</button>
                    </div>
                    <div id="qrLinkText" class="tool-status">Business ID: ${escapeHTML(currentBusinessId || "Not synced yet")}</div>
                    <div id="qrCanvasBox" class="qr-preview-box" hidden></div>
                </div>
            `;

            panel.querySelector("[data-jump]")?.addEventListener("click", () => navigateToSection("Dashboard"));

            $("generateQrBtn")?.addEventListener("click", async () => {
                if (!currentBusinessId) await syncBusinessToSupabase();
                const tableVal = $("qrTableInput")?.value || "1";
                const qrUrl = getCustomerQrUrl(tableVal);
                const box = $("qrCanvasBox");
                box.hidden = false;
                box.innerHTML = "";
                if (typeof window.QRCode === "function") {
                    new window.QRCode(box, { text: qrUrl, width: 190, height: 190 });
                }
                $("qrLinkText").textContent = `QR Link: ${qrUrl}`;
                $("qrLinkText").className = "tool-status ok";
                addActivity(`Generated QR for Table ${tableVal}`);
            });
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

    function escapeHTML(value) {
        return String(value ?? "").replace(/[&<>"']/g, char => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        })[char]);
    }

    $("menuToggle")?.addEventListener("click", () => {
        $("sidebar")?.classList.toggle("open");
    });

    loadTrialStart();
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