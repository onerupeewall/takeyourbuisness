import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = "https://muvypainpsimqooyicox.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im11dnlwYWlucHNpbXFvb3lpY294Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc5NDIwNTksImV4cCI6MjExMzUxODA1OX0.7l6Mdx24YQwvTW2Ftx5oR03utrKepGJL_Eky9TpgT7E";
const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const $ = (id) => document.getElementById(id);

let currentUser = null;
let currentBusiness = null;

function setStatus(msg, type = "") {
    const box = $("statusBox");
    if (!box) return;
    box.textContent = msg;
    box.className = `status ${type}`.trim();
}

function updateTrialBar(trialEndsAt) {
    if (!trialEndsAt) {
        $("trialText").textContent = "Trial: Business create karo";
        $("trialFill").style.width = "0%";
        return;
    }

    const msLeft = new Date(trialEndsAt).getTime() - Date.now();
    const daysLeft = Math.max(0, Math.ceil(msLeft / (1000 * 60 * 60 * 24)));
    const pct = Math.max(0, Math.min(100, (daysLeft / 7) * 100));

    $("trialText").textContent =
        daysLeft > 0 ? `7-Day Free Trial: ${daysLeft} din baaki` : "Trial khatam ho gaya";
    $("trialFill").style.width = `${pct}%`;
}

function renderMenuItems(items) {
    const tbody = $("itemsBody");
    if (!items || !items.length) {
        tbody.innerHTML = `<tr><td colspan="4" class="muted">Abhi koi item save nahi hua.</td></tr>`;
        return;
    }

    tbody.innerHTML = items
        .map(
            (item) => `
      <tr>
        <td>${item.category || "Main Menu"}</td>
        <td>${item.name}</td>
        <td>${item.diet_type || "Veg"}</td>
        <td>₹${Number(item.price || 0).toFixed(0)}</td>
      </tr>
    `
        )
        .join("");
}

async function loadMenuItems(businessId) {
    const { data, error } = await supabase
        .from("menu_items")
        .select("*")
        .eq("business_id", businessId)
        .order("created_at", { ascending: false });

    if (error) {
        setStatus("Menu load error: " + error.message, "err");
        return;
    }

    renderMenuItems(data);
}

async function loadBusinessAndItems() {
    if (!currentUser) return;

    const { data: biz, error } = await supabase
        .from("businesses")
        .select("*")
        .eq("owner_id", currentUser.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

    if (error) {
        setStatus("Business load error: " + error.message, "err");
        return;
    }

    currentBusiness = biz || null;

    if (currentBusiness) {
        $("bizName").value = currentBusiness.name || "";
        $("bizTagline").value = currentBusiness.tagline || "";
        $("bizColor").value = currentBusiness.theme_color || "#f5bd35";
        $("bizIdText").textContent = currentBusiness.id;
        updateTrialBar(currentBusiness.trial_ends_at);
        await loadMenuItems(currentBusiness.id);
    } else {
        $("bizIdText").textContent = "Not created yet";
        updateTrialBar(null);
        renderMenuItems([]);
    }
}

async function refreshSession() {
    const { data } = await supabase.auth.getSession();
    currentUser = data.session?.user || null;

    $("authCard").classList.toggle("hidden", !!currentUser);
    $("dashArea").classList.toggle("hidden", !currentUser);

    if (currentUser) {
        setStatus(`Logged in as ${currentUser.email}`, "ok");
        await loadBusinessAndItems();
    }
}

async function uploadMenuFile(file, businessId) {
    const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
    const path = `${businessId}/${Date.now()}.${ext}`;

    const { error } = await supabase.storage
        .from("menu-uploads")
        .upload(path, file, { upsert: true });

    if (error) throw error;

    const { data } = supabase.storage.from("menu-uploads").getPublicUrl(path);
    return data.publicUrl;
}

async function scanMenuWithAI(fileUrl) {
    const { data, error } = await supabase.functions.invoke("scan-menu", {
        body: { fileUrl },
    });
    if (error) throw error;
    return data;
}

async function saveScannedItems(businessId, items) {
    const rows = items.map((it) => ({
        business_id: businessId,
        category: it.category || "Main Menu",
        name: it.name || "Dish",
        price: Number(it.price) || 0,
        diet_type: it.diet_type || "Veg",
        description: it.description || "",
        is_available: true,
    }));

    const { error } = await supabase.from("menu_items").insert(rows);
    if (error) throw error;
    return rows.length;
}

function bindEvents() {
    $("loginBtn").onclick = async () => {
        const email = $("authEmail").value.trim();
        const password = $("authPassword").value;
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) return setStatus("Login failed: " + error.message, "err");
        await refreshSession();
    };

    $("signupBtn").onclick = async () => {
        const email = $("authEmail").value.trim();
        const password = $("authPassword").value;
        const { error } = await supabase.auth.signUp({ email, password });
        if (error) return setStatus("Signup failed: " + error.message, "err");
        setStatus(
            "Account ban gaya! Email confirmation on ho toh inbox check karo, warna login karo.",
            "ok"
        );
    };

    $("logoutBtn").onclick = async () => {
        await supabase.auth.signOut();
        currentBusiness = null;
        await refreshSession();
        setStatus("Logged out.");
    };

    $("saveBizBtn").onclick = async () => {
        if (!currentUser) return;
        const name = $("bizName").value.trim();
        const tagline = $("bizTagline").value.trim();
        const theme_color = $("bizColor").value;

        if (!name) return setStatus("Restaurant name daalo.", "err");

        if (currentBusiness) {
            const { data, error } = await supabase
                .from("businesses")
                .update({ name, tagline, theme_color })
                .eq("id", currentBusiness.id)
                .select()
                .single();
            if (error) return setStatus("Update error: " + error.message, "err");
            currentBusiness = data;
        } else {
            const { data, error } = await supabase
                .from("businesses")
                .insert({ owner_id: currentUser.id, name, tagline, theme_color })
                .select()
                .single();
            if (error) return setStatus("Create error: " + error.message, "err");
            currentBusiness = data;
        }

        $("bizIdText").textContent = currentBusiness.id;
        updateTrialBar(currentBusiness.trial_ends_at);
        setStatus("Restaurant profile save ho gaya!", "ok");
    };

    $("scanBtn").onclick = async () => {
        if (!currentBusiness) return setStatus("Pehle Step 1 mein restaurant save karo.", "err");
        const file = $("menuFile").files[0];
        if (!file) return setStatus("Pehle menu photo ya PDF choose karo.", "err");

        try {
            $("scanBtn").disabled = true;
            setStatus("1/3 Menu file upload ho rahi hai...");

            const fileUrl = await uploadMenuFile(file, currentBusiness.id);

            await supabase
                .from("businesses")
                .update({ menu_file_url: fileUrl })
                .eq("id", currentBusiness.id);

            setStatus("2/3 Gemini AI menu scan kar raha hai...");
            const scanned = await scanMenuWithAI(fileUrl);

            const items = Array.isArray(scanned?.items) ? scanned.items : [];
            if (!items.length) {
                throw new Error("AI ne koi items nahi nikale, clear photo try karo.");
            }

            setStatus(`3/3 ${items.length} items database mein save ho rahe hain...`);
            const count = await saveScannedItems(currentBusiness.id, items);

            await loadMenuItems(currentBusiness.id);
            setStatus(`Done! ${count} items scan aur save ho gaye.`, "ok");
        } catch (err) {
            setStatus("Scan error: " + (err.message || String(err)), "err");
        } finally {
            $("scanBtn").disabled = false;
        }
    };

    $("genQrBtn").onclick = () => {
        if (!currentBusiness) return setStatus("Pehle restaurant save karo.", "err");

        const table = ($("tableNum").value || "1").trim();
        const url = new URL("./menu.html", window.location.href);
        url.searchParams.set("b", currentBusiness.id);
        url.searchParams.set("table", table);
        const finalUrl = url.toString();

        $("qrUrlText").textContent = finalUrl;
        const box = $("qrBox");
        box.innerHTML = "";
        box.classList.remove("hidden");

        if (typeof window.QRCode === "function") {
            new window.QRCode(box, { text: finalUrl, width: 180, height: 180 });
        }
        setStatus("QR code ready hai.", "ok");
    };
}

bindEvents();

supabase.auth.onAuthStateChange((_event, session) => {
    currentUser = session?.user || null;
    refreshSession();
});

refreshSession();