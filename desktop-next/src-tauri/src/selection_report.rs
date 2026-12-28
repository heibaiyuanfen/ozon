use super::{active_shop_identity, shop_exports, AppState};
use base64::Engine;
use serde::Deserialize;
use std::io::Write;
use tauri::State;
#[derive(Deserialize)]
pub struct Block {
    kind: String,
    text: String,
}
fn escape(text: &str) -> String {
    text.chars()
        .filter(|c| !c.is_control() || *c == '\t')
        .collect::<String>()
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
}
fn paragraph(text: &str, kind: &str) -> String {
    let size = match kind {
        "title" => 36,
        "heading" => 28,
        _ => 22,
    };
    let bold = if matches!(kind, "title" | "heading" | "bold") {
        "<w:b/>"
    } else {
        ""
    };
    let prefix = if kind == "bullet" { "•  " } else { "" };
    format!(
        r#"<w:p><w:pPr><w:spacing w:after="140" w:line="340" w:lineRule="auto"/></w:pPr><w:r><w:rPr><w:rFonts w:eastAsia="Microsoft YaHei" w:ascii="Calibri"/>{bold}<w:sz w:val="{size}"/></w:rPr><w:t xml:space="preserve">{prefix}{}</w:t></w:r></w:p>"#,
        escape(text)
    )
}
fn build(title: &str, blocks: &[Block]) -> Result<Vec<u8>, String> {
    let mut content = paragraph(title, "title");
    let mut media = Vec::new();
    let mut links = String::new();
    for b in blocks {
        if b.kind != "image" {
            for line in b.text.split('\n') {
                content += &paragraph(line, &b.kind)
            }
            continue;
        }
        let encoded = b
            .text
            .strip_prefix("data:image/jpeg;base64,")
            .ok_or("图片格式错误")?;
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(encoded)
            .map_err(|e| e.to_string())?;
        let id = media.len() + 1;
        media.push((format!("word/media/image{id}.jpeg"), bytes));
        links += &format!(
            r#"<Relationship Id="rId{id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image{id}.jpeg"/>"#
        );
        content += &format!(
            r#"<w:p><w:r><w:drawing><wp:inline><wp:extent cx="1714500" cy="1714500"/><wp:docPr id="{id}" name="商品图片 {id}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="{id}" name="商品图片"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rId{id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="1714500" cy="1714500"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>"#
        );
    }
    let doc = format!(
        r#"<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>{content}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1200" w:right="1200" w:bottom="1200" w:left="1200" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>"#
    );
    let mut zip = zip::ZipWriter::new(std::io::Cursor::new(Vec::new()));
    let options = zip::write::SimpleFileOptions::default()
        .compression_method(zip::CompressionMethod::Deflated);
    let rels = |body: &str| {
        format!(
            r#"<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">{body}</Relationships>"#
        )
    };
    let parts=[("[Content_Types].xml",r#"<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>"#.to_string()),("_rels/.rels",rels(r#"<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>"#)),("word/document.xml",doc),("word/_rels/document.xml.rels",rels(&links))];
    for (name, text) in parts {
        zip.start_file(name, options).map_err(|e| e.to_string())?;
        zip.write_all(text.as_bytes()).map_err(|e| e.to_string())?;
    }
    for (name, data) in media {
        zip.start_file(name, options).map_err(|e| e.to_string())?;
        zip.write_all(&data).map_err(|e| e.to_string())?;
    }
    zip.finish()
        .map(|c| c.into_inner())
        .map_err(|e| e.to_string())
}
#[tauri::command]
pub fn export_selection_report(
    state: State<AppState>,
    shop_id: String,
    title: String,
    blocks: Vec<Block>,
) -> Result<String, String> {
    if active_shop_identity(&state)?.0 != shop_id {
        return Err("店铺已切换，请重新打开文档".into());
    }
    let dir = shop_exports(&state)?.join("选品分析");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let file = dir.join(format!(
        "选品分析_{}.docx",
        chrono::Local::now().format("%Y%m%d_%H%M%S_%f")
    ));
    std::fs::write(&file, build(&title, &blocks)?).map_err(|e| e.to_string())?;
    Ok(file.to_string_lossy().into_owned())
}
#[test]
fn report_package() {
    let bytes = build(
        "新品 & 分析",
        &[Block {
            kind: "text".into(),
            text: "理由\n利润".into(),
        }],
    )
    .unwrap();
    let mut book = zip::ZipArchive::new(std::io::Cursor::new(bytes)).unwrap();
    let mut text = String::new();
    std::io::Read::read_to_string(&mut book.by_name("word/document.xml").unwrap(), &mut text)
        .unwrap();
    assert!(text.contains("新品 &amp; 分析") && text.contains("利润"));
}
