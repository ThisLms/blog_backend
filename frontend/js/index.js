const recentPostsList = document.getElementById("recent-posts-list");
const recentPostsStatus = document.getElementById("recent-posts-status");

fetch("https://api.moonlog.dev/posts")
    .then((response) => {
        if (!response.ok) {
            throw new Error(`投稿一覧の取得に失敗しました (${response.status})`);
        }

        return response.json();
    })
    .then((data) => {
        recentPostsList.replaceChildren();

        if (data.posts.length === 0) {
            recentPostsStatus.textContent =
                data.message || "まだ投稿が登録されていません。";
            return;
        }

        for (const post of data.posts) {
            const article = document.createElement("article");

            const author = document.createElement("span");
            author.className = "post-author";
            author.textContent = `投稿者 · ${post.user_name}`;

            const title = document.createElement("h3");
            const link = document.createElement("a");

            link.href = `/pages/posts/detail.html?post_id=${post.post_id}`;
            link.textContent = post.title;

            title.append(link);

            const info = document.createElement("div");
            info.className = "post-info";

            for (const tag of post.tags) {
                const tagElement = document.createElement("span");
                tagElement.className = "tag";
                tagElement.textContent = tag.tag_name;
                info.append(tagElement);
            }

            const createdAt = document.createElement("time");
            createdAt.dateTime = post.created_at;
            createdAt.textContent = post.created_at;

            const views = document.createElement("span");
            views.textContent = `views ${post.views}`;

            info.append(createdAt, views);
            article.append(author, title, info);
            recentPostsList.append(article);
        }

        recentPostsStatus.hidden = true;
    })
    .catch((error) => {
        console.error(error);
        recentPostsStatus.textContent = "投稿一覧を取得できませんでした。時間をおいて再読み込みしてください。";
        recentPostsStatus.hidden = false;
    });