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
    const qrTableParam = (urlParams.get("table") || "").trim();
    const qrModeParam = (urlParams.get("mode") || "").trim().toLowerCase();
    const isTakeawayQr = qrModeParam === "takeaway" || qrModeParam === "no-table";
    const isCustomerQrMode = Boolean(qrMenuBusinessId);

    let businessData = {};
    let currentBusinessId = isCustomerQrMode
        ? qrMenuBusinessId
        : (localStorage.getItem("venchor_business_id") || null);
    let trialStartedAt = Date.now();
    let recentActivities = [];
    let selectedRange = "7 Days";
    let menuItemsCache = [];
    let customerCart = new Map();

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

    function getQrStorageKey() {
        return `venchor_qr_tables_${currentBusinessId || "default"}`;
    }

    function loadSavedQrTables() {
        try {
            const raw = localStorage.getItem(getQrStorageKey());
            const parsed = raw ? JSON.parse(raw) : [];
            return Array.isArray(parsed) ? parsed : [];
        } catch (_err) {
            return [];
        }
    }

    function saveQrTables(list) {
        localStorage.setItem(getQrStorageKey(), JSON.stringify(list));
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
                if (setupPage) { setupPage.hidden = true; setupPage.classList.remove("active"); }
                if (homePage) homePage.hidden = false;
                ensureTopAuthButton();
            };
        } else {
            btn.textContent = "Login";
            btn.onclick = () => {
                if (homePage) homePage.hidden = true;
                if (dashboard) dashboard.hidden = true;
                if (setupPage) { setupPage.hidden = false; setupPage.classList.add("active"); }
                showStep(step3 || step1);
            };
        }
    }

    function loadTrialStart() {
        const saved = Number(localStorage.getItem(TRIAL_STORAGE_KEY));
        if (Number.isFinite(saved) && saved > 0) trialStartedAt = saved;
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
        let label = `${daysLeft} ${daysLeft === 1 ? "day" : "days"} left`;
        if (remainingMs === 0) label = "Trial ended";
        return { daysLeft, pct, label };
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
        if (!currentBusinessId) { menuItemsCache = []; return; }
        const { data, error } = await supabase
            .from("menu_items")
            .select("*")
            .eq("business_id", currentBusinessId)
            .order("created_at", { ascending: false });
        if (!error && Array.isArray(data)) menuItemsCache = data;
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

    function getPermanentMenuQrUrl({ tableNumber = "", noTables = false } = {}) {
        const url = new URL(window.location.href);
        url.search = "";
        url.hash = "";
        if (currentBusinessId) url.searchParams.set("menu", currentBusinessId);
        if (noTables) url.searchParams.set("mode", "takeaway");
        else if (String(tableNumber || "").trim()) url.searchParams.set("table", String(tableNumber).trim());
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
        if (!total) return `<div class="tool-card" style="margin-top:14px;color:#a1a1aa;">Abhi koi menu item nahi mila.</div>`;

        return [...grouped.entries()].map(([catName, items]) => {
            const cards = items.map(item => {
                const dietType = item.diet_type || "Veg";
                const priceNum = Number(item.price || 0);
                const imgHtml = item.image_url
                    ? `<img class="dish-thumb" src="${escapeHTML(item.image_url)}" alt="${escapeHTML(item.name || "Dish")}" loading="lazy">`
                    : "";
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

            return `<section class="menu-category-block"><h4 class="menu-category-title">${escapeHTML(catName)} (${items.length})</h4><div class="menu-cards-grid">${cards}</div></section>`;
        }).join("");
    }

    function renderQrCatalog({ query = "", category = "ALL", diet = "ALL" }) {
        const { total, grouped } = groupAndFilterMenuItems({ query, category, diet });
        if (!total) return `<div class="order-card" style="color:#a1a1aa;">Abhi koi menu item nahi mila.</div>`;

        return [...grouped.entries()].map(([catName, items]) => {
            const cards = items.map(item => {
                const isNonVeg = (item.diet_type || "Veg") !== "Veg";
                const priceNum = Number(item.price || 0);
                const qty = customerCart.get(item.id)?.qty || 0;
                const ratingLabel = item.rating ? `★ ${escapeHTML(item.rating)}` : "★ New";
                const imgHtml = item.image_url
                    ? `<img class="qr-dish-img" src="${escapeHTML(item.image_url)}" alt="${escapeHTML(item.name || "Dish")}" loading="lazy">`
                    : `<div style="height:100%;display:flex;align-items:center;justify-content:center;color:#71717a;font-size:12px;">No Photo</div>`;

                const actionControl = qty > 0
                    ? `<div class="qr-qty-box">
                         <button type="button" data-cart-dec="${escapeHTML(item.id)}">−</button>
                         <span>${qty}</span>
                         <button type="button" data-cart-inc="${escapeHTML(item.id)}">+</button>
                       </div>`
                    : `<button type="button" class="qr-add-btn" data-cart-inc="${escapeHTML(item.id)}">ADD</button>`;

                return `
                    <article class="qr-dish-card">
                        <div class="qr-dish-img-wrap">${imgHtml}</div>
                        <div class="qr-dish-body">
                            <div>
                                <div class="qr-dish-top-row">
                                    <span class="qr-diet-mark ${isNonVeg ? "nonveg" : ""}"></span>
                                    <span class="qr-rating-tag">${ratingLabel}</span>
                                </div>
                                <div class="qr-dish-title">${escapeHTML(item.name || "Dish")}</div>
                                ${item.description ? `<div class="qr-dish-desc">${escapeHTML(item.description)}</div>` : ""}
                            </div>
                            <div class="qr-dish-bottom">
                                <div class="qr-price">₹${escapeHTML(priceNum.toFixed(0))}</div>
                                ${actionControl}
                            </div>
                        </div>
                    </article>
                `;
            }).join("");

            return `<section><h2 class="qr-cat-heading">${escapeHTML(catName)} (${items.length})</h2><div class="qr-menu-grid">${cards}</div></section>`;
        }).join("");
    }

    function updateCustomerCartBar() {
        const bar = $("customerCartBar");
        if (!bar) return;
        let totalQty = 0;
        let totalAmt = 0;
        customerCart.forEach(({ item, qty }) => {
            totalQty += qty;
            totalAmt += Number(item.price || 0) * qty;
        });
        if (!totalQty) { bar.hidden = true; return; }
        bar.hidden = false;
        if ($("cartSummaryCount")) $("cartSummaryCount").textContent = `${totalQty} ${totalQty === 1 ? "ITEM" : "ITEMS"}`;
        if ($("cartSummaryTotal")) $("cartSummaryTotal").textContent = `₹${totalAmt.toFixed(0)}`;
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

        if ($("customerBizName")) $("customerBizName").textContent = biz?.name || "Digital Menu";
        if ($("customerBizMeta")) {
            const modeText = isTakeawayQr ? "Takeaway · Name Only" : (qrTableParam ? `Table ${qrTableParam}` : "Read-Only Menu");
            $("customerBizMeta").textContent = `${biz?.tagline || "Permanent QR Menu"} · ${modeText}`;
        }

        await loadMenuItemsFromSupabase();
        const searchWrap = $("customerSearchWrap");
        const searchEl = $("customerSearchInput");
        const catEl = $("customerCategoryFilter");
        const catalogEl = $("customerMenuCatalog");
        let activeDiet = "ALL";

        syncCategorySelect(catEl, "ALL");

        const repaint = () => {
            if (!catalogEl) return;
            catalogEl.innerHTML = renderQrCatalog({
                query: searchEl?.value || "",
                category: catEl?.value || "ALL",
                diet: activeDiet
            });
            updateCustomerCartBar();
        };

        $("customerSearchToggle")?.addEventListener("click", () => {
            if (!searchWrap) return;
            searchWrap.hidden = !searchWrap.hidden;
            if (!searchWrap.hidden) searchEl?.focus();
        });

        $("pillVeg")?.addEventListener("click", () => {
            activeDiet = activeDiet === "Veg" ? "ALL" : "Veg";
            $("pillVeg")?.classList.toggle("active-veg", activeDiet === "Veg");
            $("pillNonVeg")?.classList.remove("active-nonveg");
            repaint();
        });

        $("pillNonVeg")?.addEventListener("click", () => {
            activeDiet = activeDiet === "Non-Veg" ? "ALL" : "Non-Veg";
            $("pillNonVeg")?.classList.toggle("active-nonveg", activeDiet === "Non-Veg");
            $("pillVeg")?.classList.remove("active-veg");
            repaint();
        });

        $("pillClearFilters")?.addEventListener("click", () => {
            activeDiet = "ALL";
            if (searchEl) searchEl.value = "";
            if (catEl) catEl.value = "ALL";
            $("pillVeg")?.classList.remove("active-veg");
            $("pillNonVeg")?.classList.remove("active-nonveg");
            repaint();
        });
        searchEl?.addEventListener("input", repaint);
        catEl?.addEventListener("change", repaint);

        catalogEl?.addEventListener("click", e => {
            const incBtn = e.target.closest("[data-cart-inc]");
            const decBtn = e.target.closest("[data-cart-dec]");
            const id = incBtn?.dataset.cartInc || decBtn?.dataset.cartDec;
            if (!id) return;
            const found = menuItemsCache.find(m => String(m.id) === String(id));
            if (!found) return;
            const current = customerCart.get(id)?.qty || 0;
            const nextQty = incBtn ? current + 1 : Math.max(0, current - 1);
            if (nextQty === 0) customerCart.delete(id);
            else customerCart.set(id, { item: found, qty: nextQty });
            repaint();
        });

        const modal = $("orderCheckoutModal");
        const orderStatusEl = $("customerOrderStatus");

        $("openOrderModalBtn")?.addEventListener("click", () => {
            if (!customerCart.size || !modal) return;
            let total = 0;
            const rows = [];
            customerCart.forEach(({ item, qty }) => {
                const sub = Number(item.price || 0) * qty;
                total += sub;
                rows.push(`<div class="qr-modal-row"><span>${escapeHTML(item.name)} × ${qty}</span><strong>₹${sub.toFixed(0)}</strong></div>`);
            });
            $("orderCartItemsList").innerHTML = rows.join("");
            $("orderModalTotal").textContent = `Total: ₹${total.toFixed(0)}`;

            const tableRow = $("orderTableRow");
            const tableDisplay = $("orderTableDisplay");
            if (tableRow && tableDisplay) {
                if (isTakeawayQr || !qrTableParam) {
                    tableRow.hidden = true;
                } else {
                    tableRow.hidden = false;
                    tableDisplay.textContent = qrTableParam;
                }
            }
            if (orderStatusEl) orderStatusEl.hidden = true;
            modal.hidden = false;
        });

        $("closeOrderModalBtn")?.addEventListener("click", () => { if (modal) modal.hidden = true; });

        $("submitCustomerOrderBtn")?.addEventListener("click", async () => {
            if (!customerCart.size) return;
            const customerName = ($("orderCustomerName")?.value || "").trim();
            if (!customerName) {
                if (orderStatusEl) {
                    orderStatusEl.hidden = false;
                    orderStatusEl.className = "tool-status err";
                    orderStatusEl.textContent = "Please enter your name so your order can be served.";
                }
                $("orderCustomerName")?.focus();
                return;
            }

            const btn = $("submitCustomerOrderBtn");
            try {
                btn.disabled = true;
                const itemsPayload = [];
                let totalAmount = 0;
                customerCart.forEach(({ item, qty }) => {
                    const price = Number(item.price || 0);
                    totalAmount += price * qty;
                    itemsPayload.push({ id: item.id, name: item.name, price, qty });
                });

                const isTakeaway = isTakeawayQr || !qrTableParam;
                const { error } = await supabase.from("orders").insert({
                    business_id: qrMenuBusinessId,
                    table_number: isTakeaway ? "Takeaway" : qrTableParam,
                    customer_name: customerName,
                    customer_phone: ($("orderCustomerPhone")?.value || "").trim(),
                    items: itemsPayload,
                    total_amount: totalAmount,
                    status: "Pending"
                });
                if (error) throw error;

                customerCart.clear();
                repaint();
                if (orderStatusEl) {
                    orderStatusEl.hidden = false;
                    orderStatusEl.className = "tool-status ok";
                    orderStatusEl.textContent = isTakeaway
                        ? `Order sent! Hum "${customerName}" ke naam se serve karenge.`
                        : `Order sent for Table ${qrTableParam} (${customerName})!`;
                }
            } catch (err) {
                if (orderStatusEl) {
                    orderStatusEl.hidden = false;
                    orderStatusEl.className = "tool-status err";
                    orderStatusEl.textContent = "Order failed: " + (err.message || String(err));
                }
            } finally {
                btn.disabled = false;
            }
        });

        repaint();
    }

    $("createBusiness")?.addEventListener("click", () => {
        if (isCustomerQrMode) return;
        homePage.hidden = true;
        setupPage.hidden = false;
        setupPage.classList.add("active");
        showStep(step1);
    });
    $("homeBack")?.addEventListener("click", () => { setupPage.hidden = true; setupPage.classList.remove("active"); homePage.hidden = false; });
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
        if (!/^[0-9]{10}$/.test(mobile)) return alert("Enter valid 10 digit mobile number.");
        $("otpSection").hidden = false;
        $("otpMessage").textContent = "Demo OTP: 123456";
    });
    $("verifyOTP")?.addEventListener("click", async () => {
        if ($("otpInput").value.trim() !== "123456") { $("otpMessage").textContent = "Incorrect OTP."; return; }
        startFreshTrial();
        recentActivities = [];
        addActivity(`Business profile created for ${businessData.name}`);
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
        document.querySelectorAll("#dashboardNav .nav-item").forEach(btn => {
            btn.classList.toggle("active", btn.dataset.section === sectionName);
        });
        $("sidebar")?.classList.remove("open");
        if (sectionName === "Dashboard") showDashboardOverview();
        else showOrdinarySection(sectionName);
    }

    function ensureSidebarFooter() {
        const sidebar = $("sidebar");
        if (!sidebar || sidebar.querySelector(".sidebar-plan-card")) return;
        const card = document.createElement("div");
        card.className = "sidebar-plan-card";
        card.innerHTML = `<strong>7-Day Free Trial</strong><p style="font-size:12px;color:#a1a1aa;margin-top:4px;">Supabase connected</p><button type="button" class="sidebar-plan-btn" data-jump="Subscription Plan">Manage Plan →</button>`;
        card.querySelector("[data-jump]")?.addEventListener("click", () => navigateToSection("Subscription Plan"));
        sidebar.appendChild(card);
    }

    function createDashboard() {
        if (isCustomerQrMode) return;
        const brandEl = $("dashBusinessName");
        if (brandEl) brandEl.innerHTML = `VENCHOR <span class="dash-brand-pill">${escapeHTML(businessData.name || "RESTAURANT")}</span>`;
        const sidebarBrand = document.querySelector(".sidebar-brand");
        if (sidebarBrand) sidebarBrand.innerHTML = `<div class="brand-icon">V</div><div class="sidebar-wordmark">VENCHOR</div><div class="sidebar-sub">Digital Menu &amp; QR</div>`;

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
        setupPage.hidden = true; setupPage.classList.remove("active");
        homePage.hidden = true; dashboard.hidden = false;
        showDashboardOverview();
        ensureTopAuthButton();
    }

    function showDashboardOverview() {
        if ($("dashboardCover")) $("dashboardCover").style.display = "none";
        if ($("dashboardInfo")) $("dashboardInfo").style.display = "block";
        const trial = getTrialStatus();
        const owner = businessData.owner || "Owner Name";
        const restName = businessData.name || "Restaurant Name";
        const savedQrs = loadSavedQrTables();

        $("businessStatus").textContent = "● Active";
        $("panelTitle").textContent = `Welcome to ${owner}`;
        $("panelDescription").textContent = `Here's how ${restName} is set up today.`;

        const panel = $("dashboardPanel");
        panel.innerHTML = `
            <div class="dash-header-row">
                <div><h2>Welcome to ${escapeHTML(owner)} 👋</h2><p>${escapeHTML(restName)}</p></div>
                <div class="dash-owner-chip"><span class="dash-avatar">${escapeHTML((owner.slice(0, 2) || "OW").toUpperCase())}</span><span>${escapeHTML(owner)}</span></div>
            </div>
            <div class="trial-green-bar"><span>7 Days Free Plan</span><span class="trial-green-badge">${escapeHTML(trial.label)}</span></div>
            <div class="dash-banner-card">
                <div class="dash-banner-main">
                    <div class="dash-logo-box">${escapeHTML((restName.slice(0, 2) || "VC").toUpperCase())}</div>
                    <div>
                        <div style="font-size:22px;font-weight:800;">${escapeHTML(restName)}</div>
                        <div class="dash-banner-sub">📍 ${escapeHTML(businessData.location || "Location not set")}</div>
                        <div class="dash-banner-sub" style="color:#f5bd35;">Business ID: ${escapeHTML(currentBusinessId || "Pending sync")}</div>
                    </div>
                </div>
                <div class="dash-divider"></div>
                <div><div style="font-size:13px;font-weight:700;margin-bottom:6px;">Trial Plan</div><span class="dash-pill-gold">${escapeHTML(trial.label)}</span></div>
                <div class="dash-divider"></div>
                <div><div class="dash-banner-sub">Status</div><div class="dash-status-text">Active</div></div>
            </div>
            <div class="dash-kpi-grid">
                <div class="kpi-card"><div style="color:#a1a1aa;font-size:13px;">Menu Items</div><div class="kpi-value">${menuItemsCache.length}</div><div class="kpi-sub">Supabase menu_items</div></div>
                <div class="kpi-card"><div style="color:#a1a1aa;font-size:13px;">Saved Table QRs</div><div class="kpi-value">${savedQrs.length}</div><div class="kpi-sub">Digital QR tab</div></div>
                <div class="kpi-card"><div style="color:#a1a1aa;font-size:13px;">Reviews</div><div class="kpi-value">—</div><div class="kpi-sub">Pending</div></div>
                <div class="kpi-card"><div style="color:#a1a1aa;font-size:13px;">Rating</div><div class="kpi-value">—</div><div class="kpi-sub">Pending</div></div>
            </div>
            <div class="dash-mid-grid">
                <div class="panel-card"><h3 style="margin-bottom:10px;">Performance (${escapeHTML(selectedRange)})</h3><div style="color:#9ca3af;font-size:13px;">Live QR scan analytics coming soon.</div></div>
                <div class="panel-card"><h3 style="margin-bottom:10px;">Recent Activities</h3><ul class="activity-list">${recentActivities.map(a => `<li class="activity-item"><span class="activity-time">${escapeHTML(a.time)}</span><span>${escapeHTML(a.text)}</span></li>`).join("")}</ul></div>
            </div>
            <div class="panel-card">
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
        panel.querySelectorAll("[data-jump]").forEach(btn => btn.addEventListener("click", () => navigateToSection(btn.dataset.jump)));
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
                    <h3>Add Menu Item (Manual)</h3>
                    <form id="manualMenuForm" class="menu-form-grid">
                        <input type="text" id="menuCategory" class="tool-input" placeholder="Category (e.g. Burgers)" required>
                        <input type="text" id="menuDishName" class="tool-input" placeholder="Dish Name (e.g. Paneer Burger)" required>
                        <select id="menuDiet" class="tool-input">
                            <option value="Veg">Veg</option>
                            <option value="Non-Veg">Non-Veg</option>
                            <option value="Egg">Egg</option>
                        </select>
                        <input type="number" id="menuPrice" class="tool-input" placeholder="Price in ₹" min="0" step="1" required>
                        <input type="text" id="menuDesc" class="tool-input menu-form-full" placeholder="Short description (optional)">
                        <input type="file" id="menuImageFile" class="tool-file menu-form-full" accept="image/*">
                        <div class="tool-actions menu-form-full">
                            <button type="submit" class="tool-button" id="saveMenuItemBtn">Save Menu Item</button>
                            <button type="button" class="tool-button secondary" data-jump="Digital QR">Manage Table QRs</button>
                            <button type="button" class="tool-button secondary" data-jump="Dashboard">Back to Dashboard</button>
                        </div>
                    </form>
                    <div id="menuToolStatus" class="tool-status">Ready.</div>
                    <div class="menu-filter-bar">
                        <input type="search" id="ownerMenuSearch" class="tool-input" placeholder="Search saved dishes...">
                        <select id="ownerCategoryFilter" class="tool-input"><option value="ALL">All Categories</option></select>
                        <select id="ownerDietFilter" class="tool-input">
                            <option value="ALL">All Diet</option><option value="Veg">Veg</option><option value="Non-Veg">Non-Veg</option><option value="Egg">Egg</option>
                        </select>
                    </div>
                    <div id="ownerMenuCatalog"></div>
                </div>
            `;
            panel.querySelectorAll("[data-jump]").forEach(b => b.addEventListener("click", () => navigateToSection(b.dataset.jump)));

            const setMenuStatus = (msg, type = "") => {
                const el = $("menuToolStatus");
                if (!el) return;
                el.textContent = msg;
                el.className = `tool-status ${type}`.trim();
            };

            const repaintOwnerMenu = () => {
                syncCategorySelect($("ownerCategoryFilter"), $("ownerCategoryFilter")?.value || "ALL");
                const catalogEl = $("ownerMenuCatalog");
                if (!catalogEl) return;
                catalogEl.innerHTML = renderMenuCatalogHtml({
                    query: $("ownerMenuSearch")?.value || "",
                    category: $("ownerCategoryFilter")?.value || "ALL",
                    diet: $("ownerDietFilter")?.value || "ALL",
                    allowDelete: true
                });
            };

            $("ownerMenuSearch")?.addEventListener("input", repaintOwnerMenu);
            $("ownerCategoryFilter")?.addEventListener("change", repaintOwnerMenu);
            $("ownerDietFilter")?.addEventListener("change", repaintOwnerMenu);

            $("manualMenuForm")?.addEventListener("submit", async e => {
                e.preventDefault();
                const btn = $("saveMenuItemBtn");
                const category = $("menuCategory")?.value.trim() || "";
                const nameVal = $("menuDishName")?.value.trim() || "";
                const diet_type = $("menuDiet")?.value || "Veg";
                const price = Number($("menuPrice")?.value || 0);
                const description = $("menuDesc")?.value.trim() || "";
                const file = $("menuImageFile")?.files?.[0] || null;
                if (!category || !nameVal) return setMenuStatus("Category aur dish name dono bharo.", "err");

                try {
                    btn.disabled = true;
                    const bizId = currentBusinessId || await syncBusinessToSupabase();
                    if (!bizId) throw new Error("Business ID nahi mila.");
                    setMenuStatus("Photo upload ho rahi hai...");
                    const image_url = file ? await uploadMenuFileToBucket(file) : "";
                    setMenuStatus("Save ho raha hai...");
                    const { error } = await supabase.from("menu_items").insert({
                        business_id: bizId, category, name: nameVal, price, diet_type, description, image_url, is_available: true
                    });
                    if (error) throw error;
                    e.target.reset();
                    await loadMenuItemsFromSupabase();
                    repaintOwnerMenu();
                    addActivity(`Added ${nameVal} (₹${price})`);
                    setMenuStatus(`Saved "${nameVal}".`, "ok");
                } catch (err) {
                    setMenuStatus("Save error: " + (err.message || String(err)), "err");
                } finally { btn.disabled = false; }
            });

            $("ownerMenuCatalog")?.addEventListener("click", async e => {
                const delBtn = e.target.closest("[data-delete-menu-id]");
                if (!delBtn || !currentBusinessId) return;
                delBtn.disabled = true;
                const { error } = await supabase.from("menu_items").delete().eq("id", delBtn.dataset.deleteMenuId).eq("business_id", currentBusinessId);
                if (error) { setMenuStatus("Delete error: " + error.message, "err"); delBtn.disabled = false; return; }
                await loadMenuItemsFromSupabase();
                repaintOwnerMenu();
                setMenuStatus("Item deleted.", "ok");
            });

            repaintOwnerMenu();
            return;
        }

        if (name === "Digital QR") {
            panel.innerHTML = `
                <div class="tool-card">
                    <h3>Unlimited Table QR Generator</h3>
                    <p style="color:#a1a1aa;margin-top:6px;">Jitne chahe utne table QR banao — ek-ek table ya bulk range (jaise 1 se 20) save kar sakte ho.</p>

                    <div class="menu-form-grid" style="margin-top:14px;">
                        <input type="text" id="singleTableInput" class="tool-input" placeholder="Single Table No. (e.g. T-01, VIP-2)">
                        <button type="button" class="tool-button" id="addSingleQrBtn">+ Add Table QR</button>
                    </div>

                    <div class="menu-form-grid" style="margin-top:12px;">
                        <input type="text" id="bulkPrefixInput" class="tool-input" value="T-" placeholder="Prefix (e.g. T-)">
                        <div style="display:grid;grid-template-columns:1fr 1fr auto;gap:8px;">
                            <input type="number" id="bulkStartInput" class="tool-input" min="1" placeholder="From (1)">
                            <input type="number" id="bulkEndInput" class="tool-input" min="1" placeholder="To (10)">
                            <button type="button" class="tool-button secondary" id="addBulkQrBtn">Add Range</button>
                        </div>
                    </div>

                    <div class="tool-actions">
                        <button type="button" class="tool-button secondary" id="addTakeawayQrBtn">+ Add Takeaway (Name Only) QR</button>
                        <button type="button" class="tool-button secondary" data-jump="Dashboard">Back to Dashboard</button>
                    </div>
                    <div id="qrManagerStatus" class="tool-status">Ready.</div>
                    <div id="savedQrGrid" class="qr-saved-grid"></div>
                </div>
            `;

            panel.querySelector("[data-jump]")?.addEventListener("click", () => navigateToSection("Dashboard"));

            const setQrStatus = (msg, type = "") => {
                const el = $("qrManagerStatus");
                if (!el) return;
                el.textContent = msg;
                el.className = `tool-status ${type}`.trim();
            };

            const renderSavedQrs = async () => {
                if (!currentBusinessId) await syncBusinessToSupabase();
                const list = loadSavedQrTables();
                const grid = $("savedQrGrid");
                if (!grid) return;

                if (!list.length) {
                    grid.innerHTML = `<div style="color:#a1a1aa;font-size:13px;">Abhi koi QR add nahi hua. Upar table number daal kar add karo.</div>`;
                    return;
                }

                grid.innerHTML = list.map((entry, idx) => {
                    const url = getPermanentMenuQrUrl({ tableNumber: entry.tableNumber, noTables: Boolean(entry.noTables) });
                    const label = entry.noTables ? "Takeaway (Name Only)" : `Table ${entry.tableNumber}`;
                    return `
                        <div class="qr-table-card" data-qr-idx="${idx}" data-qr-url="${escapeHTML(url)}" data-qr-label="${escapeHTML(label)}">
                            <div class="qr-table-card-head">
                                <strong>${escapeHTML(label)}</strong>
                                <button type="button" class="tool-button danger" data-remove-qr="${idx}">Remove</button>
                            </div>
                            <div class="qr-canvas-wrap" id="qrCanvas_${idx}"></div>
                            <div class="qr-link-mini">${escapeHTML(url)}</div>
                            <div style="display:flex;gap:6px;">
                                <button type="button" class="tool-button secondary" style="flex:1;padding:7px 10px;font-size:12px;" data-copy-qr="${idx}">Copy</button>
                                <button type="button" class="tool-button" style="flex:1;padding:7px 10px;font-size:12px;" data-download-qr="${idx}">Download</button>
                            </div>
                        </div>
                    `;
                }).join("");

                list.forEach((entry, idx) => {
                    const box = $(`qrCanvas_${idx}`);
                    if (!box || typeof window.QRCode !== "function") return;
                    const url = getPermanentMenuQrUrl({ tableNumber: entry.tableNumber, noTables: Boolean(entry.noTables) });
                    new window.QRCode(box, { text: url, width: 156, height: 156 });
                });
            };

            const addEntries = async newEntries => {
                if (!currentBusinessId) await syncBusinessToSupabase();
                const current = loadSavedQrTables();
                const keyOf = e => (e.noTables ? "TAKEAWAY" : `TABLE:${String(e.tableNumber).toLowerCase()}`);
                const existingKeys = new Set(current.map(keyOf));
                let addedCount = 0;

                for (const item of newEntries) {
                    const k = keyOf(item);
                    if (!existingKeys.has(k)) {
                        current.push(item);
                        existingKeys.add(k);
                        addedCount++;
                    }
                }
                saveQrTables(current);
                await renderSavedQrs();
                addActivity(`Added ${addedCount} QR code(s)`);
                setQrStatus(`${addedCount} QR add ho gaya. Total saved QRs: ${current.length}`, "ok");
            };

            $("addSingleQrBtn")?.addEventListener("click", async () => {
                const t = ($("singleTableInput")?.value || "").trim();
                if (!t) return setQrStatus("Table number daalo (e.g. T-01).", "err");
                await addEntries([{ tableNumber: t, noTables: false }]);
                $("singleTableInput").value = "";
            });

            $("addBulkQrBtn")?.addEventListener("click", async () => {
                const prefix = ($("bulkPrefixInput")?.value || "").trim();
                const start = Number($("bulkStartInput")?.value || 0);
                const end = Number($("bulkEndInput")?.value || 0);
                if (!start || !end || end < start || end - start > 200) {
                    return setQrStatus("Valid range daalo (e.g. 1 to 20, max 200 ek baar mein).", "err");
                }
                const batch = [];
                for (let i = start; i <= end; i++) {
                    batch.push({ tableNumber: `${prefix}${i}`, noTables: false });
                }
                await addEntries(batch);
            });

            $("addTakeawayQrBtn")?.addEventListener("click", async () => {
                await addEntries([{ tableNumber: "", noTables: true }]);
            });

            $("savedQrGrid")?.addEventListener("click", async e => {
                const remBtn = e.target.closest("[data-remove-qr]");
                if (remBtn) {
                    const idx = Number(remBtn.dataset.removeQr);
                    const list = loadSavedQrTables();
                    list.splice(idx, 1);
                    saveQrTables(list);
                    await renderSavedQrs();
                    setQrStatus("QR removed.", "ok");
                    return;
                }

                const copyBtn = e.target.closest("[data-copy-qr]");
                if (copyBtn) {
                    const card = copyBtn.closest(".qr-table-card");
                    const url = card?.dataset.qrUrl || "";
                    try { await navigator.clipboard.writeText(url); } catch (_e) { }
                    setQrStatus(`Copied: ${url}`, "ok");
                    return;
                }

                const dlBtn = e.target.closest("[data-download-qr]");
                if (dlBtn) {
                    const card = dlBtn.closest(".qr-table-card");
                    const label = (card?.dataset.qrLabel || "qr").replace(/[^a-z0-9_-]/gi, "_");
                    const img = card?.querySelector("img");
                    const canvas = card?.querySelector("canvas");
                    const dataUrl = img?.src || canvas?.toDataURL("image/png");
                    if (!dataUrl) return;
                    const a = document.createElement("a");
                    a.href = dataUrl;
                    a.download = `${label}.png`;
                    a.click();
                }
            });

            await renderSavedQrs();
            return;
        }

        if (name === "Orders") {
            const bizId = currentBusinessId || await syncBusinessToSupabase();
            const { data, error } = bizId
                ? await supabase.from("orders").select("*").eq("business_id", bizId).order("created_at", { ascending: false })
                : { data: [], error: null };
            const orders = Array.isArray(data) ? data : [];

            const ordersHtml = error
                ? `<div class="tool-status err">Orders load error: ${escapeHTML(error.message)}</div>`
                : !orders.length
                    ? `<div class="tool-card" style="color:#a1a1aa;">Abhi koi customer order nahi aaya.</div>`
                    : orders.map(ord => {
                        const targetLabel = ord.table_number && ord.table_number !== "Takeaway"
                            ? `Table ${escapeHTML(ord.table_number)}`
                            : "Takeaway (Name Only)";
                        const itemsList = Array.isArray(ord.items)
                            ? ord.items.map(it => `${escapeHTML(it.name)} × ${escapeHTML(it.qty)}`).join(", ")
                            : "";
                        const timeStr = new Date(ord.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
                        return `
                            <div class="order-card">
                                <div class="order-card-head">
                                    <div>
                                        <strong>${escapeHTML(ord.customer_name || "Customer")}</strong> · ${targetLabel}
                                        ${ord.customer_phone ? ` (${escapeHTML(ord.customer_phone)})` : ""}
                                        <div style="color:#a1a1aa;font-size:12px;margin-top:2px;">${timeStr}</div>
                                    </div>
                                    <select class="order-status-select" data-order-status-id="${escapeHTML(ord.id)}">
                                        ${["Pending", "Preparing", "Served", "Cancelled"].map(st =>
                            `<option value="${st}" ${ord.status === st ? "selected" : ""}>${st}</option>`
                        ).join("")}
                                    </select>
                                </div>
                                <div style="font-size:14px;margin-bottom:8px;">${itemsList || "Items"}</div>
                                <div style="color:#f5bd35;font-weight:800;">Total: ₹${escapeHTML(Number(ord.total_amount || 0).toFixed(0))}</div>
                            </div>
                        `;
                    }).join("");

            panel.innerHTML = `
                <div class="tool-card">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
                        <h3>Customer QR Orders (${orders.length})</h3>
                        <div class="tool-actions" style="margin-top:0;">
                            <button type="button" class="tool-button" id="refreshOrdersBtn">Refresh Orders</button>
                            <button type="button" class="tool-button secondary" data-jump="Dashboard">Back to Dashboard</button>
                        </div>
                    </div>
                    ${ordersHtml}
                </div>
            `;
            panel.querySelector("[data-jump]")?.addEventListener("click", () => navigateToSection("Dashboard"));
            $("refreshOrdersBtn")?.addEventListener("click", () => showOrdinarySection("Orders"));
            panel.querySelectorAll("[data-order-status-id]").forEach(sel => {
                sel.addEventListener("change", async () => {
                    await supabase.from("orders").update({ status: sel.value }).eq("id", sel.dataset.orderStatusId);
                    addActivity(`Order status → ${sel.value}`);
                });
            });
            return;
        }

        panel.innerHTML = `
            <div class="tool-card">
                <h3>${escapeHTML(name)}</h3>
                <p style="color:#a1a1aa;margin-top:8px;">Frontend section ready.</p>
                <div class="tool-actions"><button type="button" class="tool-button" data-jump="Dashboard">Back to Dashboard</button></div>
            </div>
        `;
        panel.querySelector("[data-jump]")?.addEventListener("click", () => navigateToSection("Dashboard"));
    }

    $("menuToggle")?.addEventListener("click", () => $("sidebar")?.classList.toggle("open"));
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