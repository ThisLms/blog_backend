"use strict";

const initializedPostImageViewers = new WeakSet();

function initializePostImageViewer(content) {
    const dialog = document.getElementById("post-image-dialog");
    const closeButton = document.getElementById("post-image-close");
    const sizeButton = document.getElementById("post-image-size");
    const originalLink = document.getElementById("post-image-original");
    const status = document.getElementById("post-image-status");
    const stage = document.getElementById("post-image-stage");
    const caption = document.getElementById("post-image-caption");

    const root = document.documentElement;
    const lockClass = "moonlog-image-viewer-open";

    if (
        !content
        || !dialog
        || !closeButton
        || !sizeButton
        || !originalLink
        || !status
        || !stage
        || !caption
    ) {
        throw new Error(
            "画像ビューアーの表示要素が見つかりません。",
        );
    }

    // dialog 미지원 환경에서는 원래 이미지 표시를 유지한다.
    if (
        typeof dialog.showModal !== "function"
        || initializedPostImageViewers.has(content)
    ) {
        return;
    }

    initializedPostImageViewers.add(content);

    let session = null;
    let backdropDown = false;

    function imageUrl(image) {
        const source = image.currentSrc || image.src;

        if (!source) {
            return null;
        }

        try {
            const url = new URL(source, document.baseURI);

            return (
                ["https:", "http:"].includes(url.protocol)
                && !url.username
                && !url.password
            )
                ? url.href
                : null;
        } catch {
            return null;
        }
    }

    function setStatus(message) {
        status.textContent = message;
        status.hidden = !message;
    }

    function cleanup(restoreFocus) {
        const previous = session;

        if (!previous) {
            return;
        }

        // 이전 이미지의 늦은 로딩 이벤트를 먼저 무효화한다.
        session = null;
        backdropDown = false;

        previous.trigger.setAttribute(
            "aria-expanded",
            "false",
        );

        previous.image.removeAttribute("src");
        stage.replaceChildren();

        caption.textContent = "";
        caption.hidden = true;
        setStatus("");

        originalLink.removeAttribute("href");

        sizeButton.disabled = true;
        sizeButton.textContent = "原寸で表示";
        dialog.classList.remove("is-original");

        // 이 기능이 추가한 잠금만 제거한다.
        if (!previous.hadLock) {
            root.classList.remove(lockClass);
        }

        if (restoreFocus) {
            const target = (
                previous.trigger.isConnected
                && !previous.trigger.disabled
            )
                ? previous.trigger
                : document.getElementById("post-detail-back");

            target?.focus({ preventScroll: true });

            window.scrollTo({
                left: previous.scrollX,
                top: previous.scrollY,
                behavior: "instant",
            });
        }
    }

    function closeViewer(restoreFocus = true) {
        if (dialog.open) {
            dialog.close();
        }

        cleanup(restoreFocus);
    }

    function openViewer(image, trigger) {
        if (session || dialog.open) {
            return;
        }

        const url = imageUrl(image);

        if (
            !url
            || !image.complete
            || !image.naturalWidth
        ) {
            return;
        }

        const enlarged = document.createElement("img");

        enlarged.className = "post-image-viewer-image";
        enlarged.alt = image.alt || "投稿の画像";
        enlarged.hidden = true;

        if (image.referrerPolicy) {
            enlarged.referrerPolicy = image.referrerPolicy;
        }

        const current = {
            trigger,
            image: enlarged,
            hadLock: root.classList.contains(lockClass),
            scrollX: window.scrollX,
            scrollY: window.scrollY,
            original: false,
            loaded: false,
        };

        session = current;

        root.classList.add(lockClass);
        dialog.classList.remove("is-original");

        trigger.setAttribute("aria-expanded", "true");

        sizeButton.disabled = true;
        sizeButton.textContent = "原寸で表示";

        originalLink.href = url;

        caption.textContent = enlarged.alt;
        caption.hidden = false;

        setStatus("画像を読み込んでいます。");

        stage.replaceChildren(enlarged);
        stage.scrollTop = 0;
        stage.scrollLeft = 0;

        enlarged.addEventListener("load", () => {
            if (session !== current) {
                return;
            }

            if (!enlarged.naturalWidth) {
                return;
            }

            current.loaded = true;
            enlarged.hidden = false;
            sizeButton.disabled = false;

            setStatus("");
        }, { once: true });

        enlarged.addEventListener("error", () => {
            if (session !== current) {
                return;
            }

            enlarged.hidden = true;
            sizeButton.disabled = true;

            setStatus(
                "画像を読み込めませんでした。"
                + "原本のリンクから確認できます。",
            );
        }, { once: true });

        try {
            dialog.showModal();
            closeButton.focus({ preventScroll: true });

            // 이벤트 등록 후 이미지 로딩을 시작한다.
            enlarged.src = url;
        } catch (cause) {
            console.error(cause);
            closeViewer(true);
        }
    }

    closeButton.addEventListener("click", () => {
        closeViewer();
    });

    dialog.addEventListener("cancel", event => {
        event.preventDefault();
        closeViewer();
    });

    dialog.addEventListener("close", () => {
        // 이전 close 이벤트가 새로 열린 창을 정리하지 않게 한다.
        if (!dialog.open) {
            cleanup(true);
        }
    });

    sizeButton.addEventListener("click", () => {
        if (!session?.loaded) {
            return;
        }

        session.original = !session.original;

        dialog.classList.toggle(
            "is-original",
            session.original,
        );

        sizeButton.textContent = session.original
            ? "画面に合わせる"
            : "原寸で表示";

        stage.scrollTop = 0;
        stage.scrollLeft = 0;
    });

    function outside(event) {
        const rect = dialog.getBoundingClientRect();

        return (
            event.clientX < rect.left
            || event.clientX > rect.right
            || event.clientY < rect.top
            || event.clientY > rect.bottom
        );
    }

    // 창 안에서 누른 뒤 바깥으로 끌었다 놓는 동작은 닫기로 처리하지 않는다.
    dialog.addEventListener("pointerdown", event => {
        backdropDown = (
            event.button === 0
            && event.target === dialog
            && outside(event)
        );
    });

    dialog.addEventListener("pointercancel", () => {
        backdropDown = false;
    });

    dialog.addEventListener("click", event => {
        const dismiss = (
            backdropDown
            && event.target === dialog
            && outside(event)
        );

        backdropDown = false;

        if (dismiss) {
            closeViewer();
        }
    });

    // 뒤로·앞으로 캐시 복원 시 열린 창과 잠금이 남지 않게 한다.
    window.addEventListener("pagehide", () => {
        closeViewer(false);
    });

    for (const image of content.querySelectorAll("img")) {
        // 기존 링크나 다른 조작 요소를 가로채지 않는다.
        if (
            image.closest(
                "a, button, summary, label, "
                + "[role='button'], [contenteditable='true']",
            )
        ) {
            continue;
        }

        // picture의 source 구성을 유지한다.
        const target = image.closest("picture") || image;
        const trigger = document.createElement("button");

        trigger.type = "button";
        trigger.className = "post-detail-image-open";
        trigger.title = "画像を拡大表示";

        trigger.setAttribute(
            "aria-label",
            (image.alt || "投稿の画像") + "を拡大表示",
        );

        trigger.setAttribute("aria-haspopup", "dialog");
        trigger.setAttribute("aria-controls", dialog.id);
        trigger.setAttribute("aria-expanded", "false");

        target.replaceWith(trigger);
        trigger.append(target);

        function updateTrigger() {
            trigger.disabled = (
                !image.complete
                || !image.naturalWidth
                || !imageUrl(image)
            );
        }

        image.addEventListener("load", updateTrigger);
        image.addEventListener("error", updateTrigger);

        trigger.addEventListener("click", () => {
            openViewer(image, trigger);
        });

        updateTrigger();
    }
}