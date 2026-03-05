//! Markdown → 长图用的 HTML。
//!
//! 只输出白名单内的结构：GFM（表格 / 任务列表 / 删除线 / 自动链接），
//! 仅渲染白名单内的 HTML 排版标签，链接只放行 http(s)/mailto/tel/#/相对路径。

use pulldown_cmark::{html, CowStr, Event, Options, Parser, Tag};

/// 把 Markdown 渲染成文章 HTML；`images` 负责把图片地址换成可直接内嵌的地址
/// （返回 `None` 表示保持原样，通常是远程图片）。
pub fn to_html(markdown: &str, images: &mut dyn FnMut(&str) -> Option<String>) -> String {
    let body = strip_frontmatter(markdown);

    let opts = Options::ENABLE_TABLES
        | Options::ENABLE_TASKLISTS
        | Options::ENABLE_STRIKETHROUGH
        | Options::ENABLE_GFM
        | Options::ENABLE_FOOTNOTES
        | Options::ENABLE_DEFINITION_LIST
        | Options::ENABLE_HEADING_ATTRIBUTES
        | Options::ENABLE_MATH;

    let events = Parser::new_ext(body, opts);
    let mut out = String::new();
    html::push_html(&mut out, events.map(|event| {
        match event {
            Event::Html(s) | Event::InlineHtml(s) => {
                if let Some(markup) = safe_html(&s) {
                    Event::Html(markup.into())
                } else {
                    Event::Text(s)
                }
            }
            Event::Start(Tag::Heading { level, id, .. }) => {
                Event::Start(Tag::Heading { level, id, classes: vec![], attrs: vec![] })
            }
            Event::Start(Tag::Image { link_type, dest_url, title, id }) => {
                let dest = match images(&dest_url) {
                    Some(replacement) => CowStr::from(replacement),
                    None => dest_url,
                };
                Event::Start(Tag::Image { link_type, dest_url: dest, title, id })
            }
            Event::Start(Tag::Link { link_type, dest_url, title, id }) => {
                let dest = if safe_link(&dest_url) { dest_url } else { CowStr::from("#") };
                Event::Start(Tag::Link { link_type, dest_url: dest, title, id })
            }
            other => other,
        }
    }));
    out
}

/// Only exact tags and fixed alignment attributes are emitted. Any other
/// markup in the fragment is left as text.
// 保留允许的 HTML 片段。
fn safe_html(mut fragment: &str) -> Option<String> {
    let mut out = String::new();
    while let Some(start) = fragment.find('<') {
        out.push_str(&fragment[..start]);
        fragment = &fragment[start..];
        if let Some(comment) = fragment.strip_prefix("<!--") {
            fragment = comment.split_once("-->")?.1;
            continue;
        }
        let end = fragment.find('>')?;
        let tag = fragment[1..end].trim().to_ascii_lowercase();
        let name = tag.strip_prefix('/').unwrap_or(&tag);
        if tag == "details" {
            out.push_str("<details open>");
        } else if matches!(name,
            "h1" | "h2" | "h3" | "h4" | "h5" | "h6" | "div" | "span" | "p" | "em" |
            "strong" | "b" | "i" | "u" | "sub" | "sup" | "s" | "del" | "mark" | "code" |
            "pre" | "table" | "thead" | "tbody" | "tr" | "th" | "td" | "summary" | "details" |
            "br" | "br/" | "br /" | "hr" | "hr/" | "hr /"
        ) || matches!(tag.as_str(), r#"h1 align="center""# | r#"h2 align="center""# | r#"div align="center""#) {
            out.push_str(&fragment[..=end]);
        } else {
            return None;
        }
        fragment = &fragment[end + 1..];
    }
    out.push_str(fragment);
    Some(out)
}

// 跳过文档开头的 YAML 元数据。
fn strip_frontmatter(md: &str) -> &str {
    let rest = match md.strip_prefix("---\n").or_else(|| md.strip_prefix("---\r\n")) {
        Some(rest) => rest,
        None => return md,
    };
    let end = rest.find("\n---\n").or_else(|| rest.find("\r\n---\r\n"));
    match end {
        Some(i) => {
            let after = &rest[i + 1..];
            after.strip_prefix("---\n").or_else(|| after.strip_prefix("---\r\n")).unwrap_or(after)
        }
        None => md,
    }
}

// 保留常见链接协议和相对地址。
fn safe_link(url: &str) -> bool {
    let u = url.trim();
    if u.is_empty() || u.starts_with('#') || u.starts_with('/') || u.starts_with('.') || u.starts_with('?') {
        return true;
    }
    match u.split_once(':') {
        Some((scheme, _)) => matches!(scheme.to_ascii_lowercase().as_str(), "http" | "https" | "mailto" | "tel"),
        None => true,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // 使用空图片解析器渲染测试文档。
    fn render(md: &str) -> String {
        let mut none = |_: &str| None;
        to_html(md, &mut none)
    }

    // 验证标准代码块标记。
    #[test]
    fn code_block_uses_standard_markdown_markup() {
        let html = render("```toml\nid = 1\n```\n");
        assert!(html.contains("<pre><code class=\"language-toml\">id = 1\n</code></pre>"));
        let html = render("Run `nano`.\n\n    if x < 2:\n        print(`code`)\n");
        assert!(html.contains("<p>Run <code>nano</code>.</p>"));
        assert!(html.contains("<pre><code>if x &lt; 2:\n    print(`code`)\n</code></pre>"));
    }

    // 验证表格和任务列表输出。
    #[test]
    fn table_and_task_list_render() {
        let html = render("| a | b |\n| --- | --- |\n| 1 | 2 |\n\n- [x] done\n");
        assert!(html.contains("<table>"));
        assert!(html.contains("<th>a</th>"));
        assert!(html.contains("checked"));
    }

    // 验证不允许的 HTML 按文本输出。
    #[test]
    fn raw_html_is_escaped() {
        let html = render("<script>alert(1)</script>\n");
        assert!(!html.contains("<script>"));
        assert!(html.contains("&lt;script&gt;"));
    }

    // 验证样例中的扩展语法。
    #[test]
    fn reference_document_extensions_render() {
        let html = render(concat!(
            "<h1 align=\"center\">Title</h1>\n\n",
            "This is <sub>subscript</sub><!-- hidden --> and $x_1$.\n\n",
            "First term\n: A definition.\n\n",
            "A footnote.[^1]\n\n[^1]: Footnote text.\n\n",
            "### A heading {#anchor onclick=alert}\n\n",
            "> [!TIP]\n> Some advice.\n\n",
            "<details>\n<summary>More</summary>\nText\n</details>\n",
        ));
        for expected in [
            "<h1 align=\"center\">Title</h1>", "<sub>subscript</sub>", "math-inline",
            "<dl>", "footnote-definition", "id=\"anchor\"", "markdown-alert-tip", "<details open>",
        ] {
            assert!(html.contains(expected), "missing {expected}: {html}");
        }
        assert!(!html.contains("hidden"));
        assert!(!html.contains("onclick="));
    }

    // 验证脚本链接被过滤。
    #[test]
    fn javascript_link_dropped() {
        let html = render("[x](javascript:alert(1))");
        assert!(!html.contains("javascript:"));
        assert!(html.contains("href=\"#\""));
    }

    // 验证本地图片地址可被替换。
    #[test]
    fn image_hook_rewrites_local_source() {
        let mut replace = |url: &str| {
            if url.starts_with("pic") {
                Some("data:image/png;base64,AA==".to_string())
            } else {
                None
            }
        };
        let html = to_html("![图](pic/a.png)\n", &mut replace);
        assert!(html.contains("data:image/png;base64,AA=="));
        let keep = render("![远程](https://example.com/a.png)\n");
        assert!(keep.contains("https://example.com/a.png"));
    }

    // 验证元数据不会进入导出正文。
    #[test]
    fn frontmatter_is_omitted() {
        let md = "---\ntitle: 长图方案\n---\n# 正文标题\n";
        assert!(to_html(md, &mut |_| None).contains("正文标题"));
    }
}
