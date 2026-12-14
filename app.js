(() => {
  "use strict";

  const supabaseLib = window.supabase;
  const configUrl = window.MYAMASFIT_SUPABASE_URL;
  const configKey = window.MYAMASFIT_SUPABASE_ANON_KEY;
  const configReady = supabaseLib
    && configUrl
    && configKey
    && !configUrl.includes("YOUR_PROJECT_ID")
    && !configKey.includes("YOUR_SUPABASE");
  const client = configReady ? supabaseLib.createClient(configUrl, configKey) : null;
  let adminRecords = { plans: [], professionals: [], gyms: [] };

  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
  const formatPrice = (cents) => new Intl.NumberFormat("sq-AL", {
    style: "currency", currency: "EUR", maximumFractionDigits: 2,
  }).format((Number(cents) || 0) / 100);
  const formatDate = (date) => date ? new Date(`${date}T00:00:00`).toLocaleDateString("sq-AL") : "—";
  const notice = (message, kind = "") => {
    const element = document.querySelector("#appNotice");
    if (!element) return;
    element.textContent = message;
    element.className = `notice ${kind}`;
  };
  const setMessage = (element, message, isError = false) => {
    if (!element) return;
    element.textContent = message;
    element.classList.toggle("error", isError);
  };
  const showSetupNotice = () => {
    const message = "Lidh Supabase për të aktivizuar llogaritë: plotëso URL-në dhe anon key te supabase-config.js, pastaj ekzekuto supabase-schema.sql në SQL Editor.";
    const authMessage = document.querySelector("#authMessage");
    if (authMessage) setMessage(authMessage, message, true);
    if (document.querySelector("#appNotice")) notice(message, "error");
  };

  async function getCurrentUser() {
    if (!client) return null;
    const { data, error } = await client.auth.getUser();
    if (error) throw error;
    return data.user;
  }

  async function userIsAdmin(userId) {
    const { data, error } = await client
      .from("admin_users")
      .select("user_id")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw error;
    return Boolean(data);
  }

  async function initAuthPage() {
    const form = document.querySelector("#authForm");
    if (!form) return;
    if (!client) {
      showSetupNotice();
      return;
    }

    const title = document.querySelector("#authTitle");
    const intro = document.querySelector("#authIntro");
    const submit = document.querySelector("#authSubmit");
    const message = document.querySelector("#authMessage");
    const resetLink = document.querySelector("#resetPassword");
    const resetForm = document.querySelector("#passwordResetForm");
    if (new URLSearchParams(location.hash.slice(1)).get("type") === "recovery") {
      form.classList.add("hidden");
      document.querySelector(".auth-tabs").classList.add("hidden");
      resetLink.classList.add("hidden");
      document.querySelector("#authTitle").textContent = "Vendos fjalëkalim të ri";
      document.querySelector("#authIntro").textContent = "Zgjidh një fjalëkalim të ri për llogarinë.";
      resetForm.classList.remove("hidden");
      resetForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        const password = new FormData(resetForm).get("password");
        const { error } = await client.auth.updateUser({ password });
        setMessage(document.querySelector("#passwordResetMessage"), error ? error.message : "Fjalëkalimi u ndryshua. Po hap panelin…", Boolean(error));
        if (!error) setTimeout(() => { location.href = "dashboard.html"; }, 900);
      });
      return;
    }
    let mode = new URLSearchParams(location.search).get("mode") === "signup" ? "signup" : "login";

    const setMode = (nextMode) => {
      mode = nextMode;
      const signup = mode === "signup";
      document.querySelectorAll(".signup-only").forEach((field) => {
        field.classList.toggle("hidden", !signup);
        const control = field.querySelector("input, select");
        if (control) control.required = signup && control.name === "full_name";
      });
      document.querySelectorAll("[data-auth-mode]").forEach((tab) => {
        tab.classList.toggle("active", tab.dataset.authMode === mode);
      });
      title.textContent = signup ? "Krijo llogari" : "Hyr në llogari";
      intro.textContent = signup ? "Hap llogarinë tënde MYAMASFIT." : "Vazhdo planin tënd të fitnesit.";
      submit.textContent = signup ? "Regjistrohu" : "Hyr";
      resetLink.classList.toggle("hidden", signup);
      setMessage(message, "");
    };

    document.querySelectorAll("[data-auth-mode]").forEach((tab) => {
      tab.addEventListener("click", () => setMode(tab.dataset.authMode));
    });
    setMode(mode);

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      submit.disabled = true;
      setMessage(message, "Duke procesuar…");
      const values = new FormData(form);
      const email = String(values.get("email") || "").trim();
      const password = String(values.get("password") || "");
      try {
        if (mode === "signup") {
          const fullName = String(values.get("full_name") || "").trim();
          const role = String(values.get("role") || "client");
          const { data, error } = await client.auth.signUp({
            email,
            password,
            options: {
              data: { full_name: fullName, role },
              emailRedirectTo: new URL("dashboard.html", location.href).href,
            },
          });
          if (error) throw error;
          if (data.session) {
            location.href = "dashboard.html";
            return;
          }
          setMessage(message, "Regjistrimi u krye. Kontrollo email-in për të konfirmuar llogarinë.");
        } else {
          const { error } = await client.auth.signInWithPassword({ email, password });
          if (error) throw error;
          const user = await getCurrentUser();
          location.href = await userIsAdmin(user.id) ? "admin.html" : "dashboard.html";
          return;
        }
      } catch (error) {
        setMessage(message, error.message || "Nuk u krye veprimi. Provo përsëri.", true);
      } finally {
        submit.disabled = false;
      }
    });

    resetLink.addEventListener("click", async (event) => {
      event.preventDefault();
      const email = String(new FormData(form).get("email") || "").trim();
      if (!email) {
        setMessage(message, "Shkruaj email-in dhe provo përsëri.", true);
        return;
      }
      const { error } = await client.auth.resetPasswordForEmail(email, {
        redirectTo: new URL("auth.html", location.href).href,
      });
      setMessage(message, error ? error.message : "Nëse email-i ekziston, do të marrësh udhëzimet për rivendosje.");
    });

    const { data: sessionData } = await client.auth.getSession();
    if (sessionData.session) {
      const isAdmin = await userIsAdmin(sessionData.session.user.id);
      location.replace(isAdmin ? "admin.html" : "dashboard.html");
    }
  }

  async function guardPage(requiredRole) {
    if (!client) {
      showSetupNotice();
      return null;
    }
    try {
      const user = await getCurrentUser();
      if (!user) {
        location.replace("auth.html");
        return null;
      }
      const isAdmin = await userIsAdmin(user.id);
      if (requiredRole === "admin" && !isAdmin) {
        location.replace("dashboard.html");
        return null;
      }
      if (requiredRole === "client" && isAdmin) {
        location.replace("admin.html");
        return null;
      }
      const { data: profile, error } = await client
        .from("profiles")
        .select("full_name, role")
        .eq("id", user.id)
        .single();
      if (error) throw error;
      document.querySelectorAll("#accountName").forEach((element) => {
        element.textContent = profile.full_name || user.email;
      });
      return { user, profile, isAdmin };
    } catch (error) {
      notice(`Nuk u verifikua llogaria: ${error.message}`, "error");
      return null;
    }
  }

  function planCard(plan) {
    return `<article class="data-card">
      <span class="tag">${escapeHtml(plan.category || "Stërvitje")}</span>
      <h3>${escapeHtml(plan.name)}</h3>
      <p>${escapeHtml(plan.description || "")}</p>
      <div class="card-meta">${Number(plan.duration_weeks)} javë · ${formatPrice(plan.price_cents)}</div>
      <button class="btn btn-primary" type="button" data-book-type="plan" data-book-id="${escapeHtml(plan.id)}" data-book-name="${escapeHtml(plan.name)}">Kërko këtë plan</button>
    </article>`;
  }

  function professionalCard(person) {
    const label = person.specialty === "nutritionist" ? "Nutricionist" : "Trajner";
    return `<article class="data-card">
      <span class="tag">${label}</span>
      <h3>${escapeHtml(person.name)}</h3>
      <p>${escapeHtml(person.bio || "Ekspert MYAMASFIT")}</p>
      <div class="card-meta">Konsultë · ${formatPrice(person.hourly_rate_cents)}</div>
      <button class="btn btn-primary" type="button" data-book-type="professional" data-book-id="${escapeHtml(person.id)}" data-book-name="${escapeHtml(person.name)}">Rezervo konsultë</button>
    </article>`;
  }

  async function loadClientDashboard(user, profile) {
    const name = profile.full_name || user.email || "atlet";
    document.querySelector("#welcomeName").textContent = name.split(" ")[0];
    const [plansRes, professionalsRes, gymsRes, bookingsRes] = await Promise.all([
      client.from("plans").select("*").eq("is_published", true).order("created_at", { ascending: false }),
      client.from("professionals").select("*").eq("is_published", true).order("created_at", { ascending: false }),
      client.from("gyms").select("*").eq("is_published", true).order("created_at", { ascending: false }),
      client.from("bookings").select("id, booking_date, status, note, plans(name), professionals(name)").eq("user_id", user.id).order("created_at", { ascending: false }),
    ]);
    for (const result of [plansRes, professionalsRes, gymsRes, bookingsRes]) {
      if (result.error) throw result.error;
    }
    document.querySelector("#myPlanCount").textContent = plansRes.data.length;
    document.querySelector("#myBookingCount").textContent = bookingsRes.data.length;
    document.querySelector("#clientPlans").innerHTML = plansRes.data.length
      ? plansRes.data.map(planCard).join("") : '<p class="muted">Nuk ka plane të publikuara ende.</p>';
    document.querySelector("#clientProfessionals").innerHTML = professionalsRes.data.length
      ? professionalsRes.data.map(professionalCard).join("") : '<p class="muted">Nuk ka ekspertë të publikuar ende.</p>';
    document.querySelector("#clientGyms").innerHTML = gymsRes.data.length
      ? gymsRes.data.map((gym) => `<article class="data-card"><span class="tag">${escapeHtml(gym.city)}</span><h3>${escapeHtml(gym.name)}</h3><p>${escapeHtml(gym.description || gym.address || "")}</p><div class="card-meta">${escapeHtml(gym.address || gym.city)}</div></article>`).join("")
      : '<p class="muted">Nuk ka palestra të publikuara ende.</p>';
    document.querySelector("#clientBookings").innerHTML = bookingsRes.data.length
      ? bookingsRes.data.map((booking) => `<tr><td>${escapeHtml(booking.plans?.name || booking.professionals?.name || "Shërbim")}</td><td>${formatDate(booking.booking_date)}</td><td>${escapeHtml(booking.status)}</td><td>${escapeHtml(booking.note || "—")}</td></tr>`).join("")
      : '<tr><td colspan="4">Nuk ke rezervime ende.</td></tr>';
    bindBookingDialog();
  }

  function bindBookingDialog() {
    const dialog = document.querySelector("#bookingDialog");
    const form = document.querySelector("#bookingForm");
    document.querySelectorAll("[data-book-type]").forEach((button) => {
      button.addEventListener("click", () => {
        form.elements.item_type.value = button.dataset.bookType;
        form.elements.item_id.value = button.dataset.bookId;
        dialog.querySelector("h2").textContent = `Rezervo: ${button.dataset.bookName}`;
        form.elements.booking_date.min = new Date().toISOString().slice(0, 10);
        setMessage(document.querySelector("#bookingMessage"), "");
        dialog.showModal();
      });
    });
    if (form.dataset.bound === "true") return;
    form.dataset.bound = "true";
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const submit = form.querySelector('[type="submit"]');
      submit.disabled = true;
      const itemType = form.elements.item_type.value;
      const payload = {
        user_id: (await getCurrentUser()).id,
        booking_date: form.elements.booking_date.value,
        note: form.elements.note.value.trim() || null,
        booking_type: itemType,
        status: "pending",
      };
      payload[itemType === "plan" ? "plan_id" : "professional_id"] = form.elements.item_id.value;
      const { error } = await client.from("bookings").insert(payload);
      submit.disabled = false;
      if (error) {
        setMessage(document.querySelector("#bookingMessage"), error.message, true);
        return;
      }
      dialog.close();
      form.reset();
      notice("Kërkesa u dërgua. Do ta shohësh te rezervimet e tua.", "success");
      const user = await getCurrentUser();
      const { data: profile } = await client.from("profiles").select("full_name, role").eq("id", user.id).single();
      await loadClientDashboard(user, profile);
    });
  }

  async function loadAdminPanel() {
    const [profilesRes, bookingsRes, plansRes, professionalsRes, gymsRes] = await Promise.all([
      client.from("profiles").select("id, full_name, email, role, created_at").order("created_at", { ascending: false }),
      client.from("bookings").select("id, user_id, booking_date, status, note, booking_type, profiles!bookings_user_id_fkey(full_name), plans(name), professionals(name)").order("created_at", { ascending: false }),
      client.from("plans").select("*").order("created_at", { ascending: false }),
      client.from("professionals").select("*").order("created_at", { ascending: false }),
      client.from("gyms").select("*").order("created_at", { ascending: false }),
    ]);
    for (const result of [profilesRes, bookingsRes, plansRes, professionalsRes, gymsRes]) {
      if (result.error) throw result.error;
    }
    const openBookings = bookingsRes.data.filter((booking) => booking.status === "pending").length;
    adminRecords = {
      plans: plansRes.data,
      professionals: professionalsRes.data,
      gyms: gymsRes.data,
    };
    document.querySelector("#adminUsersCount").textContent = profilesRes.data.length;
    document.querySelector("#adminBookingsCount").textContent = openBookings;
    document.querySelector("#adminPlansCount").textContent = plansRes.data.filter((plan) => plan.is_published).length;
    document.querySelector("#adminPlans").innerHTML = plansRes.data.length ? plansRes.data.map((plan) => `<tr>
      <td>${escapeHtml(plan.name)}</td><td>${escapeHtml(plan.category || "—")}</td><td>${Number(plan.duration_weeks)} javë</td><td>${formatPrice(plan.price_cents)}</td>
      <td><button class="table-action" type="button" data-toggle-table="plans" data-id="${escapeHtml(plan.id)}" data-value="${!plan.is_published}">${plan.is_published ? "Po" : "Jo"}</button></td>
      <td><button class="table-action" type="button" data-edit-table="plans" data-id="${escapeHtml(plan.id)}">Ndrysho</button><button class="table-action danger" type="button" data-delete-table="plans" data-id="${escapeHtml(plan.id)}">Fshi</button></td></tr>`).join("") : '<tr><td colspan="6">Nuk ka plane të shtuara.</td></tr>';
    document.querySelector("#adminProfessionals").innerHTML = professionalsRes.data.length ? professionalsRes.data.map((person) => `<tr>
      <td>${escapeHtml(person.name)}</td><td>${person.specialty === "nutritionist" ? "Nutricionist" : "Trajner"}</td><td>${formatPrice(person.hourly_rate_cents)}</td>
      <td><button class="table-action" type="button" data-toggle-table="professionals" data-id="${escapeHtml(person.id)}" data-value="${!person.is_published}">${person.is_published ? "Po" : "Jo"}</button></td>
      <td><button class="table-action" type="button" data-edit-table="professionals" data-id="${escapeHtml(person.id)}">Ndrysho</button><button class="table-action danger" type="button" data-delete-table="professionals" data-id="${escapeHtml(person.id)}">Fshi</button></td></tr>`).join("") : '<tr><td colspan="5">Nuk ka ekspertë të shtuar.</td></tr>';
    document.querySelector("#adminGyms").innerHTML = gymsRes.data.length ? gymsRes.data.map((gym) => `<tr>
      <td>${escapeHtml(gym.name)}</td><td>${escapeHtml(gym.city)}</td><td>${escapeHtml(gym.address || "—")}</td>
      <td><button class="table-action" type="button" data-toggle-table="gyms" data-id="${escapeHtml(gym.id)}" data-value="${!gym.is_published}">${gym.is_published ? "Po" : "Jo"}</button></td>
      <td><button class="table-action" type="button" data-edit-table="gyms" data-id="${escapeHtml(gym.id)}">Ndrysho</button><button class="table-action danger" type="button" data-delete-table="gyms" data-id="${escapeHtml(gym.id)}">Fshi</button></td></tr>`).join("") : '<tr><td colspan="5">Nuk ka palestra të shtuara.</td></tr>';
    document.querySelector("#adminBookings").innerHTML = bookingsRes.data.length ? bookingsRes.data.map((booking) => `<tr>
      <td>${escapeHtml(booking.profiles?.full_name || "Anëtar")}</td>
      <td>${escapeHtml(booking.plans?.name || booking.professionals?.name || booking.booking_type)}</td><td>${formatDate(booking.booking_date)}</td>
      <td>${escapeHtml(booking.status)}</td><td>${escapeHtml(booking.note || "—")}</td>
      <td><select aria-label="Ndrysho statusin e rezervimit ${escapeHtml(booking.id)}" data-booking-status="${escapeHtml(booking.id)}">
      ${["pending", "confirmed", "completed", "cancelled"].map((status) => `<option value="${status}" ${booking.status === status ? "selected" : ""}>${status}</option>`).join("")}</select></td></tr>`).join("") : '<tr><td colspan="6">Nuk ka rezervime.</td></tr>';
    document.querySelector("#adminMembers").innerHTML = profilesRes.data.length ? profilesRes.data.map((profile) => `<tr>
      <td>${escapeHtml(profile.full_name || "—")}</td><td>${escapeHtml(profile.email)}</td><td>${escapeHtml(profile.role)}</td><td>${new Date(profile.created_at).toLocaleDateString("sq-AL")}</td></tr>`).join("") : '<tr><td colspan="4">Nuk ka anëtarë.</td></tr>';
    bindAdminForms();
  }

  function bindAdminForms() {
    document.querySelectorAll("[data-admin-create]").forEach((form) => {
      if (form.dataset.bound === "true") return;
      form.dataset.bound = "true";
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        const table = form.dataset.adminCreate;
        const values = Object.fromEntries(new FormData(form).entries());
        const payload = { ...values, is_published: true };
        if (table === "plans") {
          payload.duration_weeks = Number(payload.duration_weeks);
          payload.price_cents = Math.round(Number(payload.price_cents) * 100);
        } else if (table === "professionals") {
          payload.hourly_rate_cents = Math.round(Number(payload.hourly_rate_cents) * 100);
        }
        const submit = form.querySelector('[type="submit"]');
        submit.disabled = true;
        const { error } = await client.from(table).insert(payload);
        submit.disabled = false;
        if (error) {
          notice(`Nuk u ruajt: ${error.message}`, "error");
          return;
        }
        form.reset();
        notice("U shtua me sukses.", "success");
        await loadAdminPanel();
      });
    });

    document.querySelectorAll("[data-toggle-table]").forEach((button) => {
      button.addEventListener("click", async () => {
        const { error } = await client.from(button.dataset.toggleTable)
          .update({ is_published: button.dataset.value === "true" }).eq("id", button.dataset.id);
        if (error) notice(`Nuk u përditësua: ${error.message}`, "error");
        else await loadAdminPanel();
      });
    });

    document.querySelectorAll("[data-edit-table]").forEach((button) => {
      button.addEventListener("click", async () => {
        const table = button.dataset.editTable;
        const record = adminRecords[table].find((item) => item.id === button.dataset.id);
        if (!record) return;
        let payload;
        if (table === "plans") {
          const name = window.prompt("Emri i planit:", record.name);
          if (name === null) return;
          const category = window.prompt("Kategoria:", record.category);
          if (category === null) return;
          const duration = window.prompt("Kohëzgjatja në javë:", String(record.duration_weeks));
          if (duration === null) return;
          const price = window.prompt("Çmimi në euro:", String(record.price_cents / 100));
          if (price === null) return;
          const description = window.prompt("Përshkrimi:", record.description);
          if (description === null) return;
          if (!name.trim() || !Number.isInteger(Number(duration)) || Number(duration) < 1 || Number(price) < 0 || !Number.isFinite(Number(price))) {
            notice("Kontrollo emrin, javët dhe çmimin.", "error");
            return;
          }
          payload = { name: name.trim(), category: category.trim(), duration_weeks: Number(duration), price_cents: Math.round(Number(price) * 100), description: description.trim() };
        } else if (table === "professionals") {
          const name = window.prompt("Emri i ekspertit:", record.name);
          if (name === null) return;
          const specialty = window.prompt("Specialiteti: trainer ose nutritionist", record.specialty);
          if (specialty === null) return;
          const rate = window.prompt("Tarifa për orë në euro:", String(record.hourly_rate_cents / 100));
          if (rate === null) return;
          const bio = window.prompt("Përshkrimi:", record.bio);
          if (bio === null) return;
          if (!name.trim() || !["trainer", "nutritionist"].includes(specialty) || Number(rate) < 0 || !Number.isFinite(Number(rate))) {
            notice("Kontrollo emrin, specialitetin dhe tarifën.", "error");
            return;
          }
          payload = { name: name.trim(), specialty, hourly_rate_cents: Math.round(Number(rate) * 100), bio: bio.trim() };
        } else {
          const name = window.prompt("Emri i palestrës:", record.name);
          if (name === null) return;
          const city = window.prompt("Qyteti:", record.city);
          if (city === null) return;
          const address = window.prompt("Adresa:", record.address);
          if (address === null) return;
          const description = window.prompt("Përshkrimi:", record.description);
          if (description === null) return;
          if (!name.trim() || !city.trim()) {
            notice("Emri dhe qyteti janë të detyrueshëm.", "error");
            return;
          }
          payload = { name: name.trim(), city: city.trim(), address: address.trim(), description: description.trim() };
        }
        const { error } = await client.from(table).update(payload).eq("id", record.id);
        if (error) notice(`Nuk u ruajt ndryshimi: ${error.message}`, "error");
        else {
          notice("Ndryshimet u ruajtën.", "success");
          await loadAdminPanel();
        }
      });
    });

    document.querySelectorAll("[data-delete-table]").forEach((button) => {
      button.addEventListener("click", async () => {
        if (!window.confirm("Je i sigurt që dëshiron ta fshish këtë element?")) return;
        const { error } = await client.from(button.dataset.deleteTable).delete().eq("id", button.dataset.id);
        if (error) notice(`Nuk u fshi: ${error.message}`, "error");
        else {
          notice("Elementi u fshi.", "success");
          await loadAdminPanel();
        }
      });
    });

    document.querySelectorAll("[data-booking-status]").forEach((select) => {
      select.addEventListener("change", async () => {
        const { error } = await client.from("bookings").update({ status: select.value }).eq("id", select.dataset.bookingStatus);
        if (error) {
          notice(`Statusi nuk u ndryshua: ${error.message}`, "error");
          return;
        }
        notice("Statusi i rezervimit u përditësua.", "success");
        await loadAdminPanel();
      });
    });
  }

  document.querySelectorAll("[data-signout]").forEach((button) => {
    button.addEventListener("click", async () => {
      if (!client) {
        location.href = "auth.html";
        return;
      }
      const { error } = await client.auth.signOut();
      if (error) notice(`Nuk u çkyçe: ${error.message}`, "error");
      else location.href = "index.html";
    });
  });

  if (!client && (document.querySelector("#adminPlans") || document.querySelector("#clientPlans"))) showSetupNotice();
  if (client && document.querySelector("#clientPlans")) {
    guardPage("client").then((session) => session && loadClientDashboard(session.user, session.profile))
      .catch((error) => notice(`Të dhënat nuk u ngarkuan: ${error.message}`, "error"));
  }
  if (client && document.querySelector("#adminPlans")) {
    guardPage("admin").then((session) => session && loadAdminPanel())
      .catch((error) => notice(`Paneli nuk u ngarkua: ${error.message}`, "error"));
  }
  initAuthPage();
})();
