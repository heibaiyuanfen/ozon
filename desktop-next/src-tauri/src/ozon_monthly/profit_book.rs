use super::{esc, write_named_book};
use serde_json::Value;
use std::path::Path;
fn col(i: usize) -> String {
    if i < 26 {
        char::from(65 + i as u8).to_string()
    } else {
        format!("A{}", char::from(65 + (i - 26) as u8))
    }
}
fn start(freeze: usize, widths: &[usize]) -> String {
    let mut s = format!(
        r#"<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane xSplit="1" ySplit="{freeze}" topLeftCell="B{}" activePane="bottomRight" state="frozen"/></sheetView></sheetViews><cols>"#,
        freeze + 1
    );
    for (i, w) in widths.iter().enumerate() {
        let k = i + 1;
        s += &format!(r#"<col min="{k}" max="{k}" width="{w}" customWidth="1"/>"#)
    }
    s + "</cols><sheetData>"
}
fn row(n: usize, h: usize) -> String {
    format!(r#"<row r="{n}" ht="{h}" customHeight="1">"#)
}
fn txt(cell: &str, style: usize, v: &str) -> String {
    let clean: String = v.chars().filter(|c| !c.is_control()).collect();
    format!(
        r#"<c r="{cell}" s="{style}" t="inlineStr"><is><t>{}</t></is></c>"#,
        esc(&clean)
    )
}
fn num(cell: &str, style: usize, v: &Value, f: &str) -> String {
    let expr = if f.is_empty() {
        String::new()
    } else {
        format!("<f>{}</f>", esc(f))
    };
    let (kind, cache) = if v.is_number() {
        ("n", format!("<v>{v}</v>"))
    } else if let Some(t) = v.as_str() {
        ("str", format!("<v>{}</v>", esc(t)))
    } else {
        ("str", String::new())
    };
    format!(r#"<c r="{cell}" s="{style}" t="{kind}">{expr}{cache}</c>"#)
}
fn end(mut s: String, filter: &str, merges: &[&str], red: &str) -> String {
    s += &format!(r#"</sheetData><autoFilter ref="{filter}"/>"#);
    if !merges.is_empty() {
        s += "<mergeCells>";
        for m in merges {
            s += &format!(r#"<mergeCell ref="{m}"/>"#)
        }
        s += "</mergeCells>";
    }
    if !red.is_empty() {
        s += &format!(
            r#"<conditionalFormatting sqref="{red}"><cfRule type="cellIs" dxfId="0" priority="1" operator="lessThan"><formula>0</formula></cfRule></conditionalFormatting>"#
        )
    }
    s + r#"<pageMargins left="0.25" right="0.25" top="0.4" bottom="0.4" header="0.2" footer="0.2"/><pageSetup orientation="landscape" paperSize="9" fitToWidth="1" fitToHeight="0"/></worksheet>"#
}
fn formula(k: &str, n: usize, last: usize) -> String {
    let (guard,expr)=match k{
 "C"=>("COUNT(F@,I@,J@,T@:V@)=6","F@-I@-J@-SUM(T@:V@)"),
 "D"=>("AND(ISNUMBER(C@),B@>0)","C@/B@"),
 "E"=>("AND(ISNUMBER(C@),SUM(I@:J@)>0)","C@/(I@+J@)"),
 "F"=>("AND(B@>0,COUNT(K@,O@:S@)=6)","B@-K@-SUM(O@:S@)"),
 "G"=>("AND(ISNUMBER(F@),B@>0)","F@/B@"),
 "H"=>("AND(B@>0,ISNUMBER(AD@))","B@*(1-AD@)"),
 "I"=>("AND(ISNUMBER(Z@),AA@>=0.01)","Z@*AA@"),
 "J"=>("AND(ISNUMBER(M@),AQ@>=1,INT(AQ@)=AQ@,ISNUMBER(AV@),AW@>=0.01)","M@*AV@*AW@/AQ@"),
 "K"=>("AND(B@>0,COUNT(AB@,AE@)=2)","AB@+B@*AE@"),
 "L"=>("AND(COUNT(AM@:AO@)=3,MIN(AM@:AO@)>0)","AM@*AN@*AO@/1000"),
 "M"=>("AND(AP@>=0.001,AQ@>=1,INT(AQ@)=AQ@,ISNUMBER(AU@))","AP@*AQ@+AU@"),
 "N"=>("AND(ISNUMBER(M@),COUNT(AR@:AT@)=3,MIN(AR@:AT@)>0)","M@*1000000/(AR@*AS@*AT@)"),
 "W"=>return format!(r#"IF(ISNUMBER(C{n}),"已测算","待补参数")"#),
 "AB"=>("AND(B@>0,ISNUMBER(L@))","INDEX('配送费率'!$B$3:$C$#,MIN(#-2,1+COUNTIF('配送费率'!$A$3:$A$#,\"<\"&(L@-0.000000001))),IF(B@<=300,1,2))"),
 _=>{
 let (base,rate)=match k{"O"=>("B","AC"),"P"=>("B","AF"),"Q"=>("B","AG"),"R"=>("B","AH"),"S"=>("B","AI"),"T"=>("B","AJ"),"U"=>("B","AK"),"V"=>("F","AL"),_=>return String::new()};
 return format!(r#"IF(AND(COUNT({base}{n},{rate}{n})=2,{rate}{n}>=0,{rate}{n}<=1),{base}{n}*{rate}{n},"")"#)
 }};
    format!(r#"IF({guard},{expr},"")"#)
        .replace('@', &n.to_string())
        .replace('#', &last.to_string())
}
pub(crate) fn write_profit(
    path: &Path,
    headers: Vec<String>,
    rows: Vec<Vec<Value>>,
) -> Result<(), String> {
    if headers.len() != 51
        || rows.is_empty()
        || rows.len() > 100000
        || rows.iter().any(|r| r.len() != 51)
    {
        return Err("测算列不完整".into());
    }
    let data: Value = serde_json::from_str(include_str!(
        "../../../src/data/ozon-logistics-tariffs-2026-08-28.json"
    ))
    .map_err(|e| e.to_string())?;
    let rates = data["routes"]["Екатеринбург"]
        .as_array()
        .ok_or("缺少配送档位")?;
    let mut t = start(2, &[24, 24, 24]);
    t += &row(1, 35);
    t += &txt("A1", 1, "  03    配送费率   /   莫斯科 → 叶卡捷琳堡");
    t += "</row>";
    t += &row(2, 28);
    for (i, h) in ["体积上限 L", "售价 ≤ 300 ₽", "售价 > 300 ₽"]
        .iter()
        .enumerate()
    {
        t += &txt(&format!("{}2", col(i)), 3, h)
    }
    t += "</row>";
    for (i, r) in rates.iter().enumerate() {
        let n = i + 3;
        t += &row(n, 21);
        for (j, h) in ["maxLiters", "under300", "over300"].iter().enumerate() {
            t += &num(
                &format!("{}{n}", col(j)),
                if j == 0 { 14 } else { 7 },
                &r[*h],
                "",
            )
        }
        t += "</row>"
    }
    let mut w = vec![19; 51];
    w[0] = 33;
    let mut d = start(4, &w);
    let mut a = start(6, &[17, 29, 15, 17, 15, 16, 15, 16, 15]);
    let count = rows.len();
    let last = count + 6;
    a += &row(1, 42);
    a += &txt("A1", 1, "  OZON     /     本土新品投资摘要");
    a += &txt(
        "G1",
        2,
        &format!(
            "单件测算     •     {}",
            chrono::Local::now().format("%Y.%m.%d")
        ),
    );
    a += "</row>";
    a += &row(2, 24);
    a+=&txt("A2",4,"  金额单位为卢布   /   投入按采购与头程计算   /   ROI 为单件利润 ÷ 单件投入，未年化，未考虑库存周转");
    a += "</row>";
    a += &row(3, 22);
    for (k, v) in [
        ("A3", "入选产品"),
        ("C3", "预计盈利款数"),
        ("E3", "平均利润率 · 等权"),
        ("G3", "平均 ROI · 等权"),
    ] {
        a += &txt(k, 3, v)
    }
    a += "</row>";
    a += &row(4, 34);
    a += &num("A4", 12, &Value::from(count), &format!("ROWS(B7:B{last})"));
    a += &num(
        "C4",
        12,
        &Value::from(
            rows.iter()
                .filter(|r| r[2].as_f64().is_some_and(|x| x > 0.))
                .count(),
        ),
        &format!(r#"COUNTIF(F7:F{last},">0")"#),
    );
    for (k, c, i) in [("E4", "G", 3), ("G4", "H", 4)] {
        let v: Vec<_> = rows.iter().filter_map(|r| r[i].as_f64()).collect();
        let avg = if v.is_empty() {
            Value::Null
        } else {
            Value::from(v.iter().sum::<f64>() / v.len() as f64)
        };
        a += &num(
            k,
            13,
            &avg,
            &format!(r#"IFERROR(AVERAGE({c}7:{c}{last}),"")"#),
        )
    }
    a += "</row>";
    a += &row(5, 25);
    a+=&txt("A5",4,"  图片请插入 A 列单元格内   ·   在「测算明细」修改黄色参数   ·   均值仅统计有效数值，预测结果不代表实际收益");
    a += "</row>";
    a += &row(6, 28);
    for (i, h) in [
        "产品图片",
        "商品名称",
        "售价",
        "采购＋头程",
        "预计回款",
        "单件利润",
        "利润率",
        "投入 ROI",
        "状态",
    ]
    .iter()
    .enumerate()
    {
        a += &txt(
            &format!("{}6", col(i)),
            if (5..8).contains(&i) { 2 } else { 3 },
            h,
        )
    }
    a += "</row>";
    d += &row(1, 38);
    d += &txt("A1", 1, "  02    单件测算    /    成本、费率与利润");
    d += "</row>";
    d += &row(2, 30);
    d+=&txt("A2",4,"  黄底蓝字可编辑，百分比请带 % 输入。例：采购 ¥10 × 汇率 14 = ₽140。税费按售价计，回款费按回款计。自动配送按「配送费率」查档。");
    d += "</row>";
    d += &row(3, 23);
    for (k, v) in [
        ("A3", "01    销售与收益"),
        ("I3", "02    采购与履约"),
        ("O3", "03    费用拆分"),
        ("W3", "04    计算方式"),
        ("Z3", "05    采购与费率"),
        ("AM3", "06    包装与头程"),
        ("AX3", "07    来源"),
    ] {
        d += &txt(k, 2, v)
    }
    d += "</row>";
    d += &row(4, 36);
    for (i, h) in headers.iter().enumerate() {
        d += &txt(&format!("{}4", col(i)), 3, h)
    }
    d += "</row>";
    for (i, r) in rows.iter().enumerate() {
        let n = i + 5;
        let m = n + 2;
        d += &row(n, 38);
        for (j, v) in r.iter().enumerate() {
            let k = col(j);
            let addr = format!("{k}{n}");
            let f = if (k == "M" && r[23] == "手动") || (k == "AB" && r[24] == "手动") {
                String::new()
            } else {
                formula(&k, n, rates.len() + 2)
            };
            let pc = headers[j].ends_with('%');
            if f.is_empty() && v.is_string() {
                d += &txt(&addr, if j == 0 { 9 } else { 11 }, v.as_str().unwrap())
            } else {
                let style = if f.is_empty() {
                    if pc {
                        10
                    } else {
                        9
                    }
                } else if j == 2 {
                    5
                } else if j == 3 || j == 4 {
                    6
                } else if pc {
                    8
                } else if matches!(k.as_str(), "L" | "M" | "W") {
                    14
                } else {
                    7
                };
                d += &num(&addr, style, v, &f)
            }
        }
        d += "</row>";
        a += &row(m, 85);
        a += &txt(&format!("A{m}"), 11, "");
        for (j, k, idx, style) in [
            (1, "A", 0, 14),
            (2, "B", 1, 7),
            (4, "F", 5, 7),
            (5, "C", 2, 5),
            (6, "D", 3, 6),
            (7, "E", 4, 6),
            (8, "W", 22, 11),
        ] {
            let x = format!("'测算明细'!{k}{n}");
            a += &num(
                &format!("{}{m}", col(j)),
                style,
                &r[idx],
                &format!(r#"IF({x}="","",{x})"#),
            );
            if j == 2 {
                let cost = r[8]
                    .as_f64()
                    .zip(r[9].as_f64())
                    .map(|(x, y)| Value::from(x + y))
                    .unwrap_or_default();
                a += &num(
                    &format!("D{m}"),
                    7,
                    &cost,
                    &format!(r#"IF(COUNT('测算明细'!I{n}:J{n})=2,SUM('测算明细'!I{n}:J{n}),"")"#),
                )
            }
        }
        a += "</row>";
    }
    let summary = end(
        a,
        &format!("A6:I{last}"),
        &[
            "A1:F1", "G1:I1", "A2:I2", "A3:B3", "C3:D3", "E3:F3", "G3:I3", "A4:B4", "C4:D4",
            "E4:F4", "G4:I4", "A5:I5",
        ],
        &format!("F7:H{last}"),
    );
    let detail = end(
        d,
        &format!("A4:AY{}", count + 4),
        &[
            "A1:H1", "A2:H2", "A3:H3", "I3:N3", "O3:V3", "W3:Y3", "Z3:AL3", "AM3:AW3", "AX3:AY3",
        ],
        &format!("C5:E{}", count + 4),
    );
    write_named_book(
        path,
        summary,
        vec![
            ("测算明细".into(), detail),
            (
                "配送费率".into(),
                end(t, &format!("A2:C{}", rates.len() + 2), &["A1:C1"], ""),
            ),
        ],
        "投资摘要",
    )
}
#[test]
fn profit_export_multiple() {
    let path = std::env::temp_dir().join(format!("newprofit-{}.xlsx", std::process::id()));
    let mut r = vec![Value::Null; 51];
    r[0] = "A&B".into();
    r[1] = 280.into();
    r[23] = "自动".into();
    r[24] = "自动".into();
    for (i, x) in [
        2.2, 14., 21., 0.23, 0.4, 0.01, 0.015, 0.03, 0.1, 0.015, 0., 0.03, 0.1, 11., 4., 4., 0.04,
        500., 70., 53., 32., 1., 2., 93.8,
    ]
    .iter()
    .enumerate()
    {
        r[25 + i] = Value::from(*x)
    }
    let mut b = r.clone();
    b[0] = "产品二".into();
    b[12] = 23.into();
    b[23] = "手动".into();
    write_profit(&path, vec!["测试".into(); 51], vec![r, b]).unwrap();
    let mut book = zip::ZipArchive::new(std::fs::File::open(&path).unwrap()).unwrap();
    let mut xml = String::new();
    std::io::Read::read_to_string(
        &mut book.by_name("xl/worksheets/sheet2.xml").unwrap(),
        &mut xml,
    )
    .unwrap();
    assert!(
        xml.contains("A&amp;B")
            && xml.contains("AP5*AQ5+AU5")
            && !xml.contains("AP6*AQ6+AU6")
            && xml.contains("A4:AY6")
    );
    println!("{}", path.display());
}
