"use strict";

function initializePostImageUpload({
    textarea,
    authenticatedFetch,
    onBusyChange,
    isSaving,
}) {
    const button = document.getElementById("post-write-image-button");
    const input = document.getElementById("post-write-image-file");
    const status = document.getElementById("post-write-image-status");

    let uploading = false;
    let saving = false;
    let controller = null;
    let generation = 0;

    function render() {
        const locked = uploading || saving;

        button.disabled = locked;
        input.disabled = locked;
        textarea.readOnly = locked;
        textarea.setAttribute("aria-busy", String(uploading));
    }

    function showStatus(message, failed = false) {
        status.textContent = message;
        status.hidden = !message;
        status.classList.toggle("is-error", failed);
    }

    function hasFiles(event) {
        return Array.from(
            event.dataTransfer?.types ?? [],
        ).includes("Files");
    }

    async function upload(files) {
        if (uploading || saving || isSaving()) {
            return;
        }

        if (files.length !== 1) {
            showStatus("画像は1枚ずつ選択してください。", true);
            return;
        }

        const file = files[0];

        if (!file.size || file.size > 5 * 1024 * 1024) {
            showStatus(
                "画像は1バイト以上5MiB以下にしてください。",
                true,
            );
            return;
        }

        if (
            file.type
            && !["image/png", "image/jpeg", "image/webp"]
                .includes(file.type)
        ) {
            showStatus(
                "PNG・JPEG・WebPを選択してください。",
                true,
            );
            return;
        }

        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        const original = textarea.value;
        const currentGeneration = generation;

        const requestController = new AbortController();
        controller = requestController;

        uploading = true;
        render();
        onBusyChange();

        showStatus(
            "画像をアップロードしています。完了までお待ちください。",
        );

        try {
            const body = new FormData();

            body.append("file", file);
            body.append(
                "request_id",
                crypto.randomUUID().replaceAll("-", ""),
            );

            // Content-Typeは指定しない。
            // multipartのboundaryをブラウザに設定させる。
            const response = await authenticatedFetch(
                "/images",
                {
                    method: "POST",
                    body,
                    signal: requestController.signal,
                },
            );

            if (
                !response
                || currentGeneration !== generation
            ) {
                return;
            }

            const data = await response.json().catch(() => null);

            if (!response.ok) {
                throw new Error(
                    typeof data?.detail === "string"
                        ? data.detail
                        : `画像をアップロードできませんでした (${response.status})。`,
                );
            }

            if (
                typeof data?.url !== "string"
                || !Number.isInteger(data.width)
                || data.width < 1
                || data.width > 8000
                || !Number.isInteger(data.height)
                || data.height < 1
                || data.height > 8000
            ) {
                throw new Error(
                    "画像の保存結果を確認できませんでした。",
                );
            }

            const url = new URL(data.url);

            if (
                url.origin !== "https://api.moonlog.dev"
                || url.username
                || url.password
                || url.search
                || url.hash
                || !/^\/media\/[0-9a-f]{32}\.webp$/
                    .test(url.pathname)
            ) {
                throw new Error(
                    "画像URLの形式が正しくありません。",
                );
            }

            if (currentGeneration !== generation) {
                return;
            }

            const markup =
                `\n\n<img width="${data.width}"`
                + ` height="${data.height}"`
                + ` alt="画像" src="${url.href}" />\n\n`;

            const updated =
                original.slice(0, start)
                + markup
                + original.slice(end);

            if (textarea.value !== original) {
                throw new Error(
                    "本文が変更されたため挿入できませんでした。"
                    + `画像URL: ${url.href}`,
                );
            }

            if (
                new TextEncoder().encode(updated).length
                > 65_535
            ) {
                throw new Error(
                    "本文が容量上限を超えるため挿入できませんでした。"
                    + `画像URL: ${url.href}`,
                );
            }

            textarea.setRangeText(
                markup,
                start,
                end,
                "end",
            );

            textarea.dispatchEvent(
                new Event("input", { bubbles: true }),
            );

            textarea.focus();

            showStatus(
                "画像を挿入しました。"
                + "altの「画像」を説明文に変更できます。",
            );
        } catch (cause) {
            if (currentGeneration === generation) {
                console.error(cause);

                showStatus(
                    cause instanceof TypeError
                        ? "通信に失敗しました。画像だけ保存されている可能性があります。"
                        : cause.message,
                    true,
                );
            }
        } finally {
            controller = null;
            uploading = false;

            render();
            onBusyChange();

            input.value = "";
        }
    }

    button.addEventListener("click", () => {
        input.click();
    });

    input.addEventListener("change", () => {
        void upload(Array.from(input.files));
    });

    textarea.addEventListener("dragover", event => {
        if (hasFiles(event)) {
            event.preventDefault();

            event.dataTransfer.dropEffect =
                uploading || saving ? "none" : "copy";
        }
    });

    textarea.addEventListener("drop", event => {
        if (!hasFiles(event)) {
            return;
        }

        event.preventDefault();

        void upload(
            Array.from(event.dataTransfer.files),
        );
    });

    // 入力欄の外へのファイルドロップによる画面遷移を防ぐ。
    for (const name of ["dragover", "drop"]) {
        window.addEventListener(name, event => {
            if (hasFiles(event)) {
                event.preventDefault();
            }
        });
    }

    window.addEventListener("pagehide", () => {
        generation += 1;
        controller?.abort();
        showStatus("");
    });

    render();

    return {
        get busy() {
            return uploading;
        },

        setSaving(value) {
            saving = value;
            render();
        },
    };
}