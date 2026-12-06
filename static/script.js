(() => {
    const STORAGE_KEY = "tripsure_thread_id";

    const form = document.getElementById("chat-form");
    const input = document.getElementById("message-input");
    const sendBtn = document.getElementById("send-btn");
    const messagesEl = document.getElementById("messages");
    const detailsTemplate = document.getElementById("details-template");
    const threadEl = document.getElementById("thread-id");
    const newTripBtn = document.getElementById("new-trip");
    const pipelineSteps = document.querySelectorAll(".pipeline li");
    const welcomeHTML = messagesEl.innerHTML;

    let threadId = localStorage.getItem(STORAGE_KEY);
    let busy = false;
    let progressTimer = null;

    updateThreadLabel();

    /* ---------- Helpers ---------- */

    function updateThreadLabel() {
        threadEl.textContent = threadId || "new";
    }

    function renderMarkdown(text) {
        const raw = text || "";
        if (window.marked && window.DOMPurify) {
            return DOMPurify.sanitize(marked.parse(raw));
        }
        // Fallback if the CDN scripts failed to load: show escaped plain text.
        const div = document.createElement("div");
        div.textContent = raw;
        return `<p style="white-space:pre-wrap">${div.innerHTML}</p>`;
    }

    function scrollToBottom() {
        messagesEl.scrollTop = messagesEl.scrollHeight;
    }

    function addMessage(role, content) {
        messagesEl.querySelector(".welcome")?.remove();

        const wrapper = document.createElement("div");
        wrapper.className = `message ${role}`;

        const bubble = document.createElement("div");
        bubble.className = "bubble";

        if (role === "assistant") {
            bubble.classList.add("markdown");
            bubble.innerHTML = renderMarkdown(content);
        } else {
            bubble.textContent = content;
        }

        wrapper.appendChild(bubble);
        messagesEl.appendChild(wrapper);
        scrollToBottom();
        return bubble;
    }

    function addTypingIndicator() {
        const bubble = addMessage("assistant", "");
        bubble.classList.remove("markdown");
        bubble.innerHTML = `
            <div class="typing">
                <span class="dots"><span></span><span></span><span></span></span>
                <span class="typing-label">Searching flights…</span>
            </div>`;
        return bubble.parentElement;
    }

    // The backend returns only when the whole graph has finished, so this
    // progress display is an estimate that steps through the agents over time.
    function startProgress(typingEl) {
        const labels = [
            "Searching flights…",
            "Finding hotels…",
            "Drafting your itinerary…",
            "Putting together the final plan…",
        ];
        const delays = [4000, 9000, 18000];
        let step = 0;

        const setStep = (i) => {
            pipelineSteps.forEach((li, idx) => {
                li.classList.toggle("done", idx < i);
                li.classList.toggle("active", idx === i);
            });
            const label = typingEl.querySelector(".typing-label");
            if (label) label.textContent = labels[i];
        };

        setStep(0);
        const advance = () => {
            if (step >= delays.length) return;
            progressTimer = setTimeout(() => {
                step += 1;
                setStep(step);
                advance();
            }, delays[step]);
        };
        advance();
    }

    function stopProgress(success) {
        clearTimeout(progressTimer);
        pipelineSteps.forEach((li) => {
            li.classList.remove("active");
            li.classList.toggle("done", success);
        });
        if (success) {
            setTimeout(() => pipelineSteps.forEach((li) => li.classList.remove("done")), 2500);
        }
    }

    function addActions(bubble, data) {
        const actions = document.createElement("div");
        actions.className = "actions";

        const copyBtn = document.createElement("button");
        copyBtn.type = "button";
        copyBtn.className = "link-btn";
        copyBtn.textContent = "Copy plan";
        copyBtn.addEventListener("click", async () => {
            try {
                await navigator.clipboard.writeText(data.answer || "");
                copyBtn.textContent = "Copied!";
            } catch {
                copyBtn.textContent = "Copy failed";
            }
            setTimeout(() => (copyBtn.textContent = "Copy plan"), 1500);
        });

        const downloadBtn = document.createElement("button");
        downloadBtn.type = "button";
        downloadBtn.className = "link-btn";
        downloadBtn.textContent = "Download .md";
        downloadBtn.addEventListener("click", () => {
            const blob = new Blob([data.answer || ""], { type: "text/markdown" });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = "trip-plan.md";
            a.click();
            URL.revokeObjectURL(url);
        });

        actions.append(copyBtn, downloadBtn);
        bubble.appendChild(actions);

        // Raw agent output (flights / hotels / itinerary draft) in tabs.
        const details = detailsTemplate.content.firstElementChild.cloneNode(true);
        const panel = details.querySelector(".tab-panel");
        const tabs = details.querySelectorAll(".tab");

        const show = (key) => {
            tabs.forEach((t) => t.classList.toggle("active", t.dataset.tab === key));
            const value = data[key];
            const text = typeof value === "string" ? value : JSON.stringify(value, null, 2);
            panel.innerHTML = text ? renderMarkdown(text) : "<p><em>No data returned.</em></p>";
        };
        tabs.forEach((t) => t.addEventListener("click", () => show(t.dataset.tab)));
        show("flight_results");

        bubble.appendChild(details);
    }

    function setBusy(state) {
        busy = state;
        sendBtn.disabled = state;
        input.disabled = state;
        sendBtn.textContent = state ? "Planning…" : "Plan trip";
    }

    function autoResize() {
        input.style.height = "auto";
        input.style.height = Math.min(input.scrollHeight, 180) + "px";
    }

    /* ---------- Send ---------- */

    async function sendMessage(text) {
        const message = text.trim();
        if (!message || busy) return;

        // Show only the current request/answer; earlier messages are not
        // displayed (the backend still keeps the conversation via thread_id).
        messagesEl.innerHTML = "";
        addMessage("user", message);
        input.value = "";
        autoResize();
        setBusy(true);

        const typingEl = addTypingIndicator();
        startProgress(typingEl);

        try {
            const res = await fetch("/api/chat", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ message, thread_id: threadId }),
            });

            const data = await res.json().catch(() => ({}));
            typingEl.remove();

            if (!res.ok) {
                throw new Error(data.error || data.detail || `Request failed (${res.status})`);
            }

            if (data.thread_id) {
                threadId = data.thread_id;
                localStorage.setItem(STORAGE_KEY, threadId);
                updateThreadLabel();
            }

            stopProgress(true);
            const bubble = addMessage("assistant", data.answer || "No answer returned.");
            addActions(bubble, data);
        } catch (err) {
            typingEl.remove();
            stopProgress(false);
            const msg = err instanceof TypeError
                ? "Could not reach the server. Is it running?"
                : err.message;
            addMessage("error", msg);
        } finally {
            setBusy(false);
            input.focus();
        }
    }

    /* ---------- Events ---------- */

    form.addEventListener("submit", (e) => {
        e.preventDefault();
        sendMessage(input.value);
    });

    input.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            sendMessage(input.value);
        }
    });

    input.addEventListener("input", autoResize);

    // Suggestion chips live in the welcome screen, which is replaced on send,
    // so listen on the container instead of on the chips themselves.
    messagesEl.addEventListener("click", (e) => {
        const chip = e.target.closest(".suggestion");
        if (chip) sendMessage(chip.textContent);
    });

    newTripBtn.addEventListener("click", () => {
        if (busy) return;
        threadId = null;
        localStorage.removeItem(STORAGE_KEY);
        updateThreadLabel();
        messagesEl.innerHTML = welcomeHTML;
        input.focus();
    });

    input.focus();
})();
