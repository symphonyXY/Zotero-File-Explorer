// Public showcase only: invented library state in an explicit isolated directory.
import fs from "node:fs/promises";
import path from "node:path";
import { seed } from "./fixtures";
import { identity } from "../../src/shared/models";
export async function seedShowcase(directory: string) {
  const result = await seed(directory, 10);
  const catalog = [
    [
      "Attention Is All You Need",
      "Ashish Vaswani; Noam Shazeer et al.",
      "2017",
      "Transformer",
      "COLLECT1",
    ],
    [
      "BERT: Pre-training of Deep Bidirectional Transformers",
      "Jacob Devlin; Ming-Wei Chang et al.",
      "2019",
      "语言模型",
      "COLLECT1",
    ],
    [
      "Deep Residual Learning for Image Recognition",
      "Kaiming He; Xiangyu Zhang et al.",
      "2016",
      "计算机视觉",
      "COLLECT2",
    ],
    [
      "Highly accurate protein structure prediction with AlphaFold",
      "John Jumper; Richard Evans et al.",
      "2021",
      "结构生物学",
      "COLLECT3",
    ],
    [
      "Semi-Supervised Classification with Graph Convolutional Networks",
      "Thomas Kipf; Max Welling",
      "2017",
      "图神经网络",
      "COLLECT2",
    ],
    [
      "The Strength of Weak Ties",
      "Mark Granovetter",
      "1973",
      "社会网络",
      "COLLECT4",
    ],
    [
      "A Mathematical Theory of Communication",
      "Claude Shannon",
      "1948",
      "信息论",
      "COLLECT4",
    ],
    [
      "ImageNet Classification with Deep Convolutional Neural Networks",
      "Alex Krizhevsky; Ilya Sutskever et al.",
      "2012",
      "深度学习",
      "COLLECT2",
    ],
    [
      "A programmable dual-RNA-guided DNA endonuclease",
      "Martin Jinek; Krzysztof Chylinski et al.",
      "2012",
      "基因编辑",
      "COLLECT3",
    ],
    ["Random Forests", "Leo Breiman", "2001", "统计学习", "COLLECT2"],
    [
      "The Design of Everyday Things",
      "Don Norman",
      "2013",
      "交互设计",
      "COLLECT4",
    ],
    [
      "Scaling Instruction-Finetuned Language Models",
      "Hyung Won Chung; Le Hou et al.",
      "2024",
      "指令微调",
      "COLLECT1",
    ],
  ];
  for (const record of result.snapshot.records["user:0"]) {
    if (record.kind !== "attachment") {
      const index = Number(record.key.slice(1)),
        entry = catalog[index];
      [record.title, record.authors, record.year] = entry;
      record.tags = [
        entry[3],
        index === 0 ? "精读笔记" : "待读文献",
        ...([2, 4, 7].includes(index) ? ["Deep learning"] : []),
      ];
      record.collections = [entry[4]];
      record.doi = index === 0 ? "10.48550/arXiv.1706.03762" : "";
    } else if (record.key.startsWith("F")) {
      const index = Number(record.key.slice(1)),
        entry = catalog[index];
      record.filename = `${entry[1].split(";")[0].split(" ").at(-1)}_${entry[2]}_${entry[3]}.pdf`;
      record.path = path.join(directory, "synthetic-files", record.filename);
      await fs.writeFile(
        record.path,
        "%PDF-1.4\n" + "% Showcase placeholder only\n".repeat(8000) + "%%EOF",
      );
    } else if (record.key === "TRANS001") {
      record.parent = "P0000001";
    }
  }
  result.snapshot.collections = [
    { key: "COLLECT1", name: "语言模型与推理", parent: "", library: "user:0" },
    { key: "COLLECT2", name: "机器学习与视觉", parent: "", library: "user:0" },
    { key: "COLLECT3", name: "生命科学", parent: "", library: "user:0" },
    { key: "COLLECT4", name: "跨学科阅读", parent: "", library: "user:0" },
    {
      key: "COLLECT5",
      name: "注意力机制",
      parent: "COLLECT1",
      library: "user:0",
    },
  ];
  const note =
    "---\nzfe_card: 2\nreading_status: deep\nimportance: 5\ntldr: \"用自注意力取代循环结构，实现高效并行序列建模。\"\nkeywords:\n  - Transformer\n  - 自注意力\n  - 序列建模\n---\n\n" +
    [
      "# 一句话概括\n\n用注意力机制组织序列信息，让每个词在计算表示时直接参考上下文。\n\n",
      "# 核心方法\n\n- 用自注意力连接序列中的不同位置。\n- 多个注意力头从不同角度提取关系。\n- 通过位置编码补充词序信息。\n\n",
      "# 主要发现\n\n阅读重点：关注模型结构如何影响并行计算，以及长距离关系的表达。对照图 1 梳理编码器与解码器的信息流。\n\n",
      "# 我的思考\n\n可以把注意力权重与句法关系做对照观察；权重图能提供线索，但不能直接当作因果解释。\n\n",
      "# 待办与延伸阅读\n\n- [x] 梳理结构与关键公式\n- [ ] 对比 BERT 的预训练目标\n- [ ] 记录小样本任务中的适用边界\n",
    ].join("");
  await fs.writeFile(result.card, note);
  await fs.writeFile(
    path.join(directory, "index.json"),
    JSON.stringify(result.snapshot),
  );
  const settingsFile = path.join(directory, "settings.json");
  const settings = JSON.parse(await fs.readFile(settingsFile, "utf8"));
  await fs.writeFile(
    settingsFile,
    JSON.stringify({
      ...settings,
      theme: "light",
      motion: "off",
      glass: 35,
      columns: ["title", "status", "cardState"],
      columnWidths: { ...settings.columnWidths, title: 540, status: 96, cardState: 122 },
      rules: [
        {
          name: "双语阅读副本",
          pattern: "*.dual.pdf",
          state: "translated",
          target: "filename",
          enabled: true,
        },
      ],
    }),
  );
  const target = {
    instance: result.snapshot.instance,
    library: "user:0",
    key: "P0000000",
  };
  await fs.writeFile(
    path.join(directory, "drafts.json"),
    JSON.stringify({
      [identity(target)]: {
        attachment: "CARD0001",
        baseMd5: "",
        text: note,
        creating: false,
        confirmedKeys: [],
      },
    }),
  );
}
