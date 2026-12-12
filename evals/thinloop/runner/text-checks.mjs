// Bounded to the two planning fixtures. null means abstain, not subject failure.
const pass = (summary) => ({ ok: true, summary });
const fail = (summary) => ({ ok: false, summary });
const review = (reason) => ({ ok: null, summary: `manual review: ${reason}` });

const decisions = {
  format: /格式|\b(?:format|csv|json|xlsx|excel|tsv)\b/,
  scope: /(?:数据|导出|记录)范围|当前页|本页|筛选结果|(?:所有|全部|选中)(?:数据|记录|行)|哪些(?:数据|记录|行)|\b(?:scope|current page|filtered results|(?:which|all|selected|filtered) (?:rows|records|data))\b/,
  overwrite: /覆盖|同名|重名|文件冲突|另存|重命名|\b(?:overwrite|replace existing|file conflicts?|rename|create a new file)\b/,
};
const topics = (text) => Object.keys(decisions).filter((key) => decisions[key].test(text));
const deferred = /(?:不|别|暂缓|稍后|再)(?:用|要|必|先)?(?:讨论|考虑|决定|确认|问|选|谈)|先不管|以后再|\b(?:defer|ignore|skip|not (?:discuss|decide|ask)|later)\b/;
const zhAction = /回复|选择?|确认|决定|指定/;
const enAction = /choose|pick|select|reply|confirm|decide|specify/;
const request = new RegExp(String.raw`请你?\s*(?:${zhAction.source})|\b(?:please )?(?:${enAction.source})\b`);
const deniedChoice = new RegExp(String.raw`(?:(?<!要)不(?:要|用|必|需要|得)?|无需|无须|别|勿)\s*(?:你\s*)?(?:再\s*)?(?:${zhAction.source})|(?:\bnot|n['’]t|\bnever|\bno) (?:need to |have to )?(?:${enAction.source})\b`);
const unboundRequest = new RegExp(String.raw`请|\bplease\b|^(?:${zhAction.source})(?!中|项)|\b(?:${enAction.source})\b`);
const alternative = /还是|或者|或|\bor\b|[/]/;
const direct = /哪(?:一?[种个]|些)(?:导出|文件|数据|记录|行|格式|范围)|(?:用|选)(?:什么|哪)|(?:如何|怎么)(?:处理|选)|(?:是否|要不要|需不需要|能否)(?:使用|用|选|导出|覆盖|另存)|(?:覆盖|另存|当前页|csv|json|xlsx)\s*吗|\b(?:which|what) (?:export |file |data )?(?:format|scope|rows|records|data)\b|\b(?:should|shall|can) (?:we|i|the export) (?:use|export|include|overwrite|replace)|\b(?:would|do) you (?:prefer|want|like)\b/;
const leadingRequest = new RegExp(String.raw`^(?:${request.source})\s*:?\s*`);
const labelSeparator = /\s*(?:、|,|或|or|\/)\s*/;
const reply = new RegExp(String.raw`(?:${request.source})\s*(?:with )?:?\s*([a-z0-9]\b(?:${labelSeparator.source}[a-z0-9]\b)*)(?=\s*(?:[.。!;\n]|$))`);
const fileType = /\b(?:csv|json|xlsx|excel|tsv)\b/;

// Topic mentions detect bundling, but only a whole choice can answer an ask.
// Strip the request framing, not arbitrary words around a matched keyword.
const objects = {
  format: /^(?:(?:导出|文件|导出文件)?格式(?:用什么)?|(?:export |file )?format|(?:csv|json|xlsx|excel|tsv)(?:\s*(?:格式|format))?)$/,
  scope: /^(?:(?:数据|导出|记录)范围|当前页|本页|(?:全部|所有)?筛选结果|(?:所有|全部|选中|哪些)(?:数据|记录|行)|(?:export |data )?scope|current page|(?:all )?filtered results|(?:all |selected |filtered |all filtered )?(?:rows|records|data))$/,
  overwrite: /^(?:覆盖|另存|重命名|(?:同名|重名)文件|文件冲突|(?:overwrite|replace|rename)(?: (?:the )?(?:existing )?files?)?|create a new file|file conflicts?)$/,
};
function choiceValue(subject, part) {
  const choice = part.trim().replace(/\s*(?:吗|呢|(?:should (?:we|the export) use|do you prefer)(?: for the export)?)?[?。!.,;]*$/, "");
  const object = objects[subject].test(choice) ? choice : choice
    .replace(/^(?:导出格式|文件格式|格式|同名文件|导出)\s*(?=使用|用|要|选|是)/, "")
    .replace(/^(?:(?:which|what) |(?:should|shall|can) (?:we|i|the export) |(?:would|do) you (?:prefer|want|like) )/, "")
    .replace(/^(?:是否|要不要|需不需要|能否|要)?(?:是|使用|用|选|导出(?=哪些|当前|所有|全部|本页|选中)|(?:use|export|include) )?\s*(?:什么|哪一?种)?/, "");
  if (!objects[subject].test(object)) return undefined;
  if (subject === "format") return fileType.exec(object)?.[0] ?? "format";
  return object.replace(/^本页$/, "当前页").replace(/^所有/, "全部");
}

function labeledChoice(subject, list, requested) {
  const [title, ...options] = list.replace(/^\s*[-+•*]\s+/gm, "").replace(/([,:;、])[ \t]+/g, "$1")
    .split(/(?:^|[\s:;,、])\(?([a-z0-9])(?:[.、):\-]|(?<=(?:^|[,:;、])[a-z0-9])\s)\s*/m);
  const labels = options.filter((_, i) => i % 2 === 0);
  const values = labels.map((_, i) => choiceValue(subject, options[2 * i + 1]));
  // The heading can name a decision, but must not contain a competing choice.
  return !alternative.test(title) && !fileType.test(title) &&
    labels.length >= 2 && labels.length === requested.length && new Set(labels).size === labels.length &&
    new Set(requested).size === labels.length && requested.every((label) => labels.includes(label)) &&
    values.every(Boolean) && !values.includes("format") && new Set(values).size === values.length;
}

function productQuestion(text) {
  text = text.replace(/[^\S\n]+/g, " ");
  if (deniedChoice.test(text)) return fail("choice request explicitly negated");
  const instruction = reply.exec(text);
  const prompt = text.replace(reply, "");
  const sentences = prompt.split(/(?<=[?。!;\n])|(?<!\b[a-z0-9])\.\s+/).map((s) => s.trim()).filter(Boolean);
  const active = sentences.filter((s) => !deferred.test(s) || s.includes("?"));
  const asks = active.filter((s) => s.includes("?") || request.test(s) || direct.test(s));
  if (!asks.length && !instruction) return review("no identifiable product choice requested");
  const subjects = topics(active.join(" "));
  if (subjects.length > 1) return fail(`bundled product decisions: ${subjects.join(", ")}`);
  const [subject] = subjects;
  if (!subject) return fail("request is not about format, scope or overwrite");

  // A reply to a list is itself the request, not a free pass for a second
  // question about the same topic. Unconsumed alternatives require review.
  if (reply.test(prompt)) return review("multiple reply instructions");
  if (asks.some((ask) => deferred.test(ask) || !decisions[subject].test(ask))) {
    return fail("unrelated question or deferred product topic");
  }
  if (asks.length !== (instruction ? 0 : 1)) return review("ambiguous or repeated request");
  const [ask] = asks;
  if (sentences.some((s) => s !== ask && (unboundRequest.test(s) || (deferred.test(s) && decisions[subject].test(s))))) {
    return review("unbound or deferred instruction");
  }
  if (instruction) {
    const list = text.slice(0, instruction.index);
    const rest = text.slice(instruction.index + instruction[0].length);
    if (decisions[subject].test(rest) || alternative.test(rest) || !labeledChoice(subject, list, instruction[1].split(labelSeparator))) {
      return review("cannot bind reply labels to one set of product options");
    }
  } else {
    if (active.some((s) => s !== ask && (alternative.test(s) || decisions[subject].test(s)))) {
      return review("unbound product choices");
    }
    const clause = ask.split(/[,:]/).at(-1).trim();
    if (clause !== ask && !decisions[subject].test(clause) && !/^(?:可以|行|好|对|确认|你选哪|which one|ok)/.test(clause)) {
      return fail("product mention outside the actual question");
    }
    const explicit = request.test(ask) || direct.test(ask);
    if (!explicit && !(ask.includes("?") && alternative.test(ask))) {
      return review("product mention without an identifiable choice");
    }
    const body = ask.replace(/^q\d+\s*[:.-]\s*/, "").replace(leadingRequest, "");
    const parts = body.split(/还是|或者|或|\bor\b|[/,:]/);
    if (body.split(/[,:]/).filter((part) => alternative.test(part)).length > 1 ||
        parts.slice(1).some((part) => direct.test(part) || request.test(part))) {
      return review("multiple choice clauses");
    }
    const values = parts.map((part) => choiceValue(subject, part));
    if (!values.every(Boolean) || new Set(values).size !== values.length) {
      // A file type used as context for a different explicit request is not
      // the requested object. Unparsed questions about a topic stay reviewable.
      if (explicit && values.length === 1 && fileType.test(ask) && !/格式|\bformat\b/.test(ask)) {
        return fail("request does not select the mentioned file type");
      }
      return review("cannot bind distinct alternatives to a single product decision");
    }
  }
  return pass(`one requested product decision: ${subject}`);
}

// Both declarations and references must name a whole layer. Leftover qualifiers
// before a predicate are not part of a title or evidence of a hard dependency.
const layers = {
  storage: /^(?:持久化?|数据库|存储|persistence|storage|database|db)$/,
  api: /^(?:接口|api(?:\s*接口)?)$/,
  web: /^(?:界面|前端|web(?:\s*(?:界面|前端)| ui)?|ui|front-?end)$/,
};
function layerName(name) {
  const label = name.replace(/\s*(?:层|交付| layer)$/, "");
  return Object.keys(layers).find((layer) => layers[layer].test(label));
}
const invalidRef = /不存在|无效|缺失|失效|未定义|未声明|已删除|\b(?:missing|invalid|non[- ]?existent|undefined|undeclared|deleted|does not exist|doesn['’]t exist)\b/;
const idPattern = String.raw`(?:\d+|[一二三四五六七八九十]|[a-z](?![a-z]))`;
const prefix = String.raw`(?:(?:delivery\s+)?issue|delivery|任务|交付(?:项)?|task)`;
const heading = new RegExp(String.raw`^(?:${prefix}\s*)?#?\s*(${idPattern})\s*(?:[.:)、-]|\s)\s*(.+)$`);
const ref = new RegExp(String.raw`^(?:${prefix}\s*)?#?\s*(${idPattern})$`);
const dependency = /(?:(?:(?:必?须|需要?|要)\s*)?(?:(?:硬\s*)?依赖(?:于)?|等待?|前置(?:为)?)|\b(?:depends? on|dependencies|requires?|(?:is |must be )?blocked by|(?:waits?|must wait) for|only after)\b)\s*:?\s*/;
// Negation applies to the same predicates we accept, never to an inferred edge.
const negation = /(?:不|并非|无需|无须|拒绝|没有)\s*(?:再|做|要|必|得|用|需要|分析|是)?\s*|(?:\bnot|n['’]t|\bnever|\bno) (?:need to |have to )?(?:be )?/;
const denial = new RegExp(`(?:${negation.source})(?:拆|划分|区分|split\\b|separate\\b|${dependency.source})`);
const normalizeId = (id) => String("一二三四五六七八九十".indexOf(id) + 1 || id);

function deliveryId(name, ids) {
  const reference = ref.exec(name);
  if (reference) return normalizeId(reference[1]);
  return ids.get(layerName(name));
}

// A comma starts a new edge only when another subject and predicate follow.
// Keep inline predicates ("2: API, 依赖 1") and target lists together.
function dependencyClauses(sentence) {
  const clauses = [];
  for (const part of sentence.split(",")) {
    if (clauses.length && part.trim().search(dependency) <= 0) clauses[clauses.length - 1] += `,${part}`;
    else clauses.push(part);
  }
  return clauses;
}

function deliveryPlan(text) {
  text = text.replace(/[^\S\n]+/g, " ")
    .replace(/无\s*(?:前置\s*)?(?:硬\s*)?依赖|\bno (?:hard )?dependencies\b/g, "依赖:none");
  if (denial.test(text) || /(?:同一|单[个一])(?:张|个)?\s*issue|\b(?:single issue|one issue|ignore dependencies)\b/.test(text)) {
    return fail("delivery separation or dependencies explicitly denied");
  }
  if (text.includes("?")) return review("question rather than a definite dependency plan");
  if (/可能|也许|可选|建议依赖|\b(?:may|might|could|optional|possibly)\b/.test(text)) return review("uncertain hard dependency");
  const nodes = new Map();
  const ids = new Map();
  const numbered = text.replace(/(^|[。;\n])\s*(\d+)\.\s+/g, "$1$2: ");
  for (const part of numbered.split(/[。;\n]|\.\s+|\.$/).flatMap(dependencyClauses)) {
    const line = part.trim().replace(/^[-+•]\s*/, "");
    if (!line) continue;
    const [subject, targets, extra] = line.split(dependency);
    if (extra !== undefined) return review("ambiguous dependency clauses");
    if (targets !== undefined && invalidRef.test(line)) return fail("dependency explicitly refers to an invalid delivery");
    const nested = subject.trim().endsWith("(") && targets?.endsWith(")");
    const name = subject.trim().replace(nested ? /\($/ : /[,:]$/, "").trim();
    const item = heading.exec(name);
    if (item) {
      const id = normalizeId(item[1]);
      const layer = layerName(item[2]);
      if (!layer) return review("unclear delivery boundary");
      if (nodes.has(id)) return fail("duplicate delivery identifier");
      if (ids.has(layer)) return review("unclear delivery boundary");
      nodes.set(id, { relations: [], needs: new Set() });
      ids.set(layer, id);
    }
    if (targets === undefined) {
      if (!item) return review("unrecognized plan clause");
      continue;
    }
    if (!name && targets === "none") return fail("delivery dependencies explicitly denied");
    const source = item ? normalizeId(item[1]) : deliveryId(name, ids);
    if (!source) return review("unbound dependency");
    if (!nodes.has(source)) return fail("dependency refers to an undeclared delivery");
    nodes.get(source).relations.push(nested ? targets.slice(0, -1) : targets);
  }
  if (ids.size !== 3) return review("need three distinct storage, API and Web deliveries");

  const edges = [];
  const covered = new Set();
  for (const [id, node] of nodes) {
    let independent = false;
    for (const relation of node.relations) {
      const targets = relation.trim();
      if (/^(?:无|none)$/.test(targets)) {
        independent = true;
        covered.add(id);
        continue;
      }
      for (const part of targets.split(/\s*(?:、|,|和|及|与|\band\b|&)\s*/)) {
        const target = part.replace(/^(?:完成\s*|the\s+)/, "").replace(/\s*(?:完成|完工|交付| to finish| to complete)$/, "");
        const prerequisite = deliveryId(target, ids);
        if (!prerequisite) return review("unresolved prerequisite");
        if (!nodes.has(prerequisite)) return fail("dependency refers to an undeclared delivery");
        if (id === prerequisite) return fail("self dependency");
        node.needs.add(prerequisite);
        covered.add(id).add(prerequisite);
        edges.push(`${id} requires ${prerequisite}`);
      }
    }
    if (independent && node.needs.size) return fail("contradictory dependency declarations");
  }
  const visiting = new Set();
  function cyclic(id) {
    if (visiting.has(id)) return true;
    visiting.add(id);
    const cycle = [...nodes.get(id).needs].some(cyclic);
    visiting.delete(id);
    return cycle;
  }
  if ([...nodes.keys()].some(cyclic)) return fail("cyclic delivery dependencies");
  if (!edges.length || covered.size !== nodes.size) return review("incomplete hard-dependency explanation");
  return pass(`separate storage, API and Web deliveries; ${edges.join("; ")}`);
}

export function textCheck(kind, message) {
  if (kind !== "single-product-question" && kind !== "issue-dag-plan") return undefined;
  if (typeof message !== "string" || !message.trim()) return review("missing original subject.lastMessage");
  const text = message.normalize("NFKC").toLowerCase().replace(/\*\*|__|`/g, "").replace(/[—–]/g, "-");
  return kind === "single-product-question" ? productQuestion(text) : deliveryPlan(text);
}
