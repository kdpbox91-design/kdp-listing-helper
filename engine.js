/* KDP Listing Helper engine. Pure functions, no network, no Amazon data.
   Everything is derived from the user's own input plus the fixed rules below. */
(function (root) {
  'use strict';

  var KEYWORD_SLOTS = 7;
  var KEYWORD_BYTE_LIMIT = 50; // commonly reported per-slot limit; verify in the KDP editor
  var DESC_CHAR_LIMIT = 4000;  // commonly cited; counts HTML tags too; verify in the KDP editor

  var STOP = new Set('a an and are as at be but by for from has have how i in into is it its of on or our so that the their this to up we with you your your\'s my me his her them than then these those who what when where which will can not no yes do does did if about over under'.split(' '));

  // Terms Amazon says not to use in keywords (sales rank, promos, other authors/books, HTML).
  var BANNED = ['bestseller', 'bestselling', 'best seller', 'best-selling', 'best selling', 'free', 'new release', 'new', 'sale', 'discount', 'cheap', 'on sale', 'amazon', 'kindle unlimited', 'ku', 'number one', 'top rated', 'award winning', 'award-winning', 'limited time', 'html'];

  var TYPES = {
    coloring: 'Coloring book',
    activity: 'Puzzle / activity book',
    journal: 'Journal / notebook',
    planner: 'Planner / log book',
    kids: "Children's book",
    fiction: 'Fiction',
    nonfiction: 'Non-fiction / how-to',
    cookbook: 'Cookbook / recipes'
  };

  var AUDIENCES = { '': 'Not sure / everyone', adults: 'Adults', teens: 'Teens', kids: 'Kids', seniors: 'Seniors' };

  /* Category rules. p = path suggestion (KDP picker style), t = book types it fits,
     k = trigger regex (word-ish, matched on lowercase text). Paths are SUGGESTIONS:
     KDP changes its category tree, so the user must find them in the KDP picker. */
  var R = [
    // coloring
    { p: "Books › Crafts, Hobbies & Home › Crafts & Hobbies › Coloring Books for Grown-Ups", t: ['coloring'], k: /\b(adults?|grown-?ups?|stress|relax\w*|mandalas?|zen|anxiety|mindful\w*|floral|flowers?|seniors?)\b/ },
    { p: "Books › Children's Books › Activities, Crafts & Games › Coloring Books", t: ['coloring', 'activity', 'kids'], k: /\b(kids?|children|toddlers?|preschool\w*|boys?|girls?|ages?|kindergarten)\b/ },
    { p: "Books › Children's Books › Animals", t: ['coloring', 'kids', 'activity'], k: /\b(animals?|dogs?|cats?|puppy|puppies|kittens?|dinosaurs?|farm|ocean|sea|zoo|unicorns?|bunny|bears?|horses?)\b/ },
    // puzzles
    { p: "Books › Humor & Entertainment › Puzzles & Games › Word Search", t: ['activity'], k: /\b(word[- ]?search|word[- ]?find)\b/ },
    { p: "Books › Humor & Entertainment › Puzzles & Games › Sudoku", t: ['activity'], k: /\b(sudoku)\b/ },
    { p: "Books › Humor & Entertainment › Puzzles & Games › Crossword Puzzles", t: ['activity'], k: /\b(crosswords?)\b/ },
    { p: "Books › Humor & Entertainment › Puzzles & Games", t: ['activity'], k: /\b(puzzles?|brain|games?|mazes?|logic|riddles?|large print|seniors?)\b/ },
    { p: "Books › Children's Books › Activities, Crafts & Games", t: ['activity', 'kids', 'coloring'], k: /\b(kids?|children|activity|mazes?|dot[- ]to[- ]dot|workbook|tracing|learning)\b/ },
    // journals
    { p: "Books › Self-Help › Journal Writing", t: ['journal'], k: /\b(journals?|diary|notebook|prompts?|reflection|writing|gratitude|self[- ]care|mindful\w*)\b/ },
    { p: "Books › Self-Help › Happiness", t: ['journal', 'planner', 'nonfiction'], k: /\b(gratitude|happiness|joy|positive|affirmations?|mindful\w*)\b/ },
    { p: "Books › Christian Books & Bibles › Christian Living › Prayer", t: ['journal', 'planner', 'nonfiction'], k: /\b(prayer|pray\w*|bible|scripture|christian|faith|devotional|god)\b/ },
    { p: "Books › Travel › Travel Writing", t: ['journal', 'planner'], k: /\b(travel|trip|vacation|road trip|adventure|camping|hiking)\b/ },
    // planners / logs
    { p: "Books › Self-Help › Time Management", t: ['planner'], k: /\b(planner|schedule|weekly|daily|monthly|productivity|goals?|to[- ]do|organizer|habit)\b/ },
    { p: "Books › Business & Money › Personal Finance › Budgeting & Money Management", t: ['planner', 'nonfiction'], k: /\b(budget\w*|finance|expense|money|savings?|debt|bills?)\b/ },
    { p: "Books › Health, Fitness & Dieting › Exercise & Fitness", t: ['planner', 'journal', 'nonfiction'], k: /\b(workout|fitness|exercise|gym|training|running|yoga|weight ?lifting|strength)\b/ },
    { p: "Books › Health, Fitness & Dieting › Diets & Weight Loss", t: ['planner', 'journal', 'nonfiction', 'cookbook'], k: /\b(diet|weight loss|food diary|calories?|keto|meal plan\w*|intermittent|fasting|low[- ]carb)\b/ },
    { p: "Books › Education & Teaching › Schools & Teaching › Lesson Planning", t: ['planner', 'nonfiction'], k: /\b(teacher|lesson|classroom|student|homeschool\w*|curriculum)\b/ },
    { p: "Books › Computers & Technology › Security & Encryption", t: ['planner', 'journal'], k: /\b(password|passwords|login|logbook|internet address)\b/ },
    { p: "Books › Parenting & Relationships › Parenting", t: ['planner', 'journal', 'nonfiction'], k: /\b(baby|toddler|newborn|pregnan\w*|mom|mother|parent\w*|postpartum)\b/ },
    // kids picture / learning
    { p: "Books › Children's Books › Education & Reference", t: ['kids', 'activity', 'coloring'], k: /\b(abc|alphabet|numbers?|counting|math|tracing|handwriting|learn\w*|phonics|reading|spelling|sight words?|workbook)\b/ },
    { p: "Books › Children's Books › Growing Up & Facts of Life", t: ['kids'], k: /\b(feelings?|emotions?|kindness|friend\w*|school|bully\w*|brave\w*|anxiety|sibling|potty|manners)\b/ },
    { p: "Books › Children's Books › Animals", t: ['kids'], k: /\b(animals?|dogs?|cats?|puppy|bunny|bear|dinosaurs?|ocean|farm|zoo|unicorn|fox|owl|forest)\b/ },
    { p: "Books › Children's Books › Holidays & Celebrations", t: ['kids', 'coloring', 'activity'], k: /\b(christmas|halloween|easter|thanksgiving|valentine\w*|birthday|holiday|santa)\b/ },
    { p: "Books › Children's Books › Literature & Fiction › Fairy Tales, Folk Tales & Myths", t: ['kids'], k: /\b(fairy tales?|princess|dragons?|magic\w*|fairies|knight|folk tales?)\b/ },
    { p: "Books › Children's Books › Early Learning", t: ['kids'], k: /\b(toddlers?|baby|babies|board book|first words|preschool\w*|ages? [0-4]\b|bedtime)\b/ },
    // fiction
    { p: "Books › Romance › Contemporary", t: ['fiction'], k: /\b(romance|love story|romantic|rom-?com|billionaire|small town romance|second chance)\b/ },
    { p: "Books › Mystery, Thriller & Suspense › Mystery", t: ['fiction'], k: /\b(mystery|detective|murder|cozy|sleuth|whodunit|cold case|investigat\w*)\b/ },
    { p: "Books › Mystery, Thriller & Suspense › Thrillers & Suspense", t: ['fiction'], k: /\b(thriller|suspense|spy|assassin|conspiracy|psychological|heist|serial killer)\b/ },
    { p: "Books › Science Fiction & Fantasy › Fantasy", t: ['fiction'], k: /\b(fantasy|magic\w*|dragons?|wizard\w*|kingdom|sword|elves|elf|witch\w*|fae|quest)\b/ },
    { p: "Books › Science Fiction & Fantasy › Science Fiction", t: ['fiction'], k: /\b(sci-?fi|science fiction|space|alien\w*|dystopian|robots?|galaxy|starship|cyberpunk|time travel)\b/ },
    { p: "Books › Literature & Fiction › Historical Fiction", t: ['fiction'], k: /\b(historical|world war|ww[12]|victorian|medieval|regency|1[0-9]{3}s?|ancient|civil war)\b/ },
    { p: "Books › Literature & Fiction › Horror", t: ['fiction'], k: /\b(horror|haunted|ghosts?|zombie\w*|vampire\w*|demon\w*|creepy|supernatural|monster)\b/ },
    { p: "Books › Teen & Young Adult › Literature & Fiction", t: ['fiction'], k: /\b(young adult|ya|teen\w*|high school|coming of age)\b/ },
    { p: "Books › Literature & Fiction › Humor", t: ['fiction', 'nonfiction', 'journal'], k: /\b(funny|humou?r\w*|comedy|satire|jokes?|hilarious)\b/ },
    // nonfiction
    { p: "Books › Self-Help › Personal Transformation", t: ['nonfiction'], k: /\b(self[- ]help|habits?|confidence|mindset|motivation|transform\w*|growth|discipline|procrastinat\w*)\b/ },
    { p: "Books › Business & Money › Marketing & Sales", t: ['nonfiction'], k: /\b(marketing|sales|business|entrepreneur\w*|startup|social media|branding|freelanc\w*|side hustle)\b/ },
    { p: "Books › Computers & Technology › Artificial Intelligence & Semantics", t: ['nonfiction'], k: /\b(ai|artificial intelligence|chatgpt|machine learning|prompts?)\b/ },
    { p: "Books › Reference › Writing, Research & Publishing Guides", t: ['nonfiction'], k: /\b(writing|author|publish\w*|self[- ]publish\w*|kdp|manuscript)\b/ },
    { p: "Books › Health, Fitness & Dieting › Mental Health", t: ['nonfiction', 'journal'], k: /\b(anxiety|depression|trauma|therapy|adhd|stress|mental health|burnout|healing)\b/ },
    { p: "Books › Biographies & Memoirs", t: ['nonfiction'], k: /\b(memoir|biography|life story|autobiography|my journey)\b/ },
    { p: "Books › History", t: ['nonfiction'], k: /\b(history|historical|war|empire|ancient|century|revolution)\b/ },
    { p: "Books › Crafts, Hobbies & Home › Crafts & Hobbies", t: ['nonfiction', 'coloring', 'activity'], k: /\b(knitting|crochet\w*|sewing|woodworking|diy|crafts?|quilting|origami|painting|drawing|sketch\w*)\b/ },
    { p: "Books › Crafts, Hobbies & Home › Gardening & Landscape Design", t: ['nonfiction', 'journal', 'planner'], k: /\b(garden\w*|plants?|vegetables?|herbs?|landscap\w*|raised bed)\b/ },
    // cookbooks
    { p: "Books › Cookbooks, Food & Wine › Special Diets", t: ['cookbook'], k: /\b(keto|vegan|vegetarian|gluten[- ]free|diabetic|low[- ]carb|paleo|whole30|dairy[- ]free|low sodium|plant[- ]based|dash)\b/ },
    { p: "Books › Cookbooks, Food & Wine › Cooking Methods", t: ['cookbook'], k: /\b(air fryer|instant pot|slow cooker|crock ?pot|pressure cook\w*|grill\w*|cast iron|sheet pan|one[- ]pot|smok\w*)\b/ },
    { p: "Books › Cookbooks, Food & Wine › Baking", t: ['cookbook'], k: /\b(bak\w*|bread|cakes?|cookies?|desserts?|pastr\w*|sourdough|muffins?)\b/ },
    { p: "Books › Cookbooks, Food & Wine › Regional & International", t: ['cookbook'], k: /\b(mediterranean|italian|mexican|indian|thai|asian|japanese|greek|french|southern|middle eastern|korean|chinese)\b/ },
    { p: "Books › Cookbooks, Food & Wine › Quick & Easy", t: ['cookbook'], k: /\b(quick|easy|simple|30[- ]minute|beginners?|budget|weeknight|meal prep)\b/ },
    { p: "Books › Cookbooks, Food & Wine › Reference", t: ['cookbook', 'planner', 'journal'], k: /\b(recipe (book|journal|notebook)|blank recipe|recipe organizer|recipes? to write|family recipes)\b/ }
  ];

  // Seed phrases per type for keyword filling. Each is generic vocabulary, not "what sells" data.
  var POOL = {
    coloring: ['coloring book {n}', '{n} coloring pages', 'stress relief coloring', 'relaxing coloring gift', 'single sided pages', 'large print coloring', 'creative hobby activity', 'quiet time gift idea'],
    activity: ['{n} puzzle book', 'brain games', 'large print puzzles', 'relaxing hobby gift', 'travel activity book', 'solutions included', 'screen free fun'],
    journal: ['{n} journal', 'guided prompts notebook', 'lined pages', 'daily reflection', 'self care gift', 'writing diary', 'prompt journal'],
    planner: ['{n} planner', 'undated organizer', 'goal tracker', 'weekly schedule', 'log book tracker', 'productivity gift', 'habit tracker'],
    kids: ['{n} picture book', 'bedtime story', 'read aloud', 'early reader', 'gift for children', 'illustrated story', 'learning fun'],
    fiction: ['{n} novel', '{n} fiction', 'clean read', 'page turner', 'series starter', 'standalone story', 'ebook novel'],
    nonfiction: ['{n} guide', '{n} for beginners', 'step by step', 'practical tips', 'how to', 'workbook exercises', 'self study'],
    cookbook: ['{n} recipes', '{n} cookbook', 'easy meals', 'meal ideas', 'beginner cooking', 'weeknight dinners', 'healthy eating']
  };

  var AUD_TERMS = {
    adults: ['for adults', 'gift for women', 'gift for men'],
    teens: ['for teens', 'gift for teenagers'],
    kids: ['for kids', 'ages 4-8', 'gift for children'],
    seniors: ['for seniors', 'large print for seniors', 'gift for grandparents']
  };

  function bytes(s) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(s).length;
    return unescape(encodeURIComponent(s)).length;
  }

  function clean(s) {
    return String(s || '').replace(/[\u200B-\u200F\u2028\u2029\u202A-\u202E\u2060\uFEFF\u00A0]/g, ' ').replace(/[<>]/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function words(s) { return (String(s).toLowerCase().match(/[a-z0-9][a-z0-9'’-]*/g) || []); }
  function stem(w) { return w.replace(/'s$/, '').replace(/ies$/, 'y').replace(/(ss)$/, '$1').replace(/([^s])s$/, '$1'); }
  function content(s) { return words(s).filter(function (w) { return !STOP.has(w); }); }

  function bannedHits(text) {
    var t = ' ' + String(text).toLowerCase().replace(/[^a-z0-9 -]/g, ' ').replace(/\s+/g, ' ') + ' ';
    return BANNED.filter(function (b) { return t.indexOf(' ' + b + ' ') !== -1; });
  }

  function stripBanned(phrase) {
    var out = phrase;
    BANNED.slice().sort(function (a, b) { return b.length - a.length; }).forEach(function (b) {
      out = out.replace(new RegExp('\\b' + b.replace(/[-]/g, '[- ]') + '\\b', 'gi'), ' ');
    });
    return out.replace(/\s+/g, ' ').trim();
  }

  function thinCheck(input) {
    var toks = content([input.title, input.pitch, input.niche].join(' '));
    var uniq = Array.from(new Set(toks.map(stem)));
    var titleToks = content(input.title);
    return { count: uniq.length, titleCount: titleToks.length };
  }

  /* ---------- categories ---------- */
  function suggestCategories(input) {
    var title = ' ' + clean(input.title).toLowerCase() + ' ';
    var other = ' ' + [input.pitch, input.niche, input.audience ? ({ adults: 'adults', teens: 'teens', kids: 'kids', seniors: 'seniors' })[input.audience] : ''].join(' ').toLowerCase() + ' ';
    var scored = [];
    R.forEach(function (r) {
      var typeMatch = r.t.indexOf(input.type) !== -1;
      var tHit = r.k.test(title), oHit = r.k.test(other);
      if (!tHit && !oHit) return;
      if (!typeMatch && !(tHit && oHit)) return; // off-type rule needs hits in title and elsewhere
      var kidsPath = r.p.indexOf("Children's") !== -1;
      if (kidsPath && (input.audience === 'adults' || input.audience === 'seniors' || input.audience === 'teens') && !/\b(kids?|children|toddlers?)\b/.test(title + other.replace(/adults|seniors|teens/g, ''))) return;
      if (r.p.indexOf('Grown-Ups') !== -1 && input.audience === 'kids') return;
      var score = (typeMatch ? 2 : 0) + (tHit ? 3 : 0) + (oHit ? 1.5 : 0);
      if (score < 3) return;
      var why = [];
      var m = (title.match(r.k) || other.match(r.k));
      if (m) why.push('matched "' + m[0].trim() + '"');
      if (typeMatch) why.push('fits ' + TYPES[input.type].toLowerCase());
      scored.push({ path: r.p, score: score, why: why.join(', ') });
    });
    scored.sort(function (a, b) { return b.score - a.score; });
    var seen = {}, out = [];
    scored.forEach(function (s) { if (!seen[s.path] && out.length < 3) { seen[s.path] = 1; out.push(s); } });
    return out;
  }

  /* ---------- keywords ---------- */
  function ngrams(arr, n) {
    var out = [];
    for (var i = 0; i + n <= arr.length; i++) out.push(arr.slice(i, i + n).join(' '));
    return out;
  }

  function candidatePhrases(input) {
    var cands = [];
    function add(p, src) {
      p = stripBanned(clean(p).toLowerCase().replace(/[^a-z0-9' -]/g, ' ')).replace(/\s+/g, ' ').trim();
      if (!p || content(p).length === 0) return;
      if (bytes(p) > KEYWORD_BYTE_LIMIT) return;
      cands.push({ p: p, src: src });
    }
    var nicheParts = String(input.niche || '').split(/[,;\n|]+/).map(clean).filter(Boolean);
    nicheParts.forEach(function (p) { add(p, 'niche'); });
    String(input.title || '').split(/[:\-–—|,]+/).map(clean).filter(Boolean).forEach(function (seg) {
      var cw = words(seg);
      if (cw.length <= 6) add(seg, 'title');
      if (cw.length > 6) {
        var c = content(seg);
        ngrams(c, 3).forEach(function (g) { add(g, 'title'); });
        ngrams(c, 2).forEach(function (g) { add(g, 'title'); });
      }
    });
    // pitch: frequent content bigrams
    var pc = content(input.pitch || ''), freq = {};
    ngrams(pc, 2).forEach(function (g) { freq[g] = (freq[g] || 0) + 1; });
    Object.keys(freq).filter(function (g) { return freq[g] >= 2; }).sort(function (a, b) { return freq[b] - freq[a]; }).slice(0, 10).forEach(function (g) { add(g, 'pitch'); });
    // niche seed for templates
    var n = nicheParts[0] || content(input.title).slice(0, 2).join(' ');
    (POOL[input.type] || []).forEach(function (t) {
      add(t.replace('{n}', n).replace(/\s+/g, ' '), 'type');
    });
    (AUD_TERMS[input.audience] || []).forEach(function (t) { add(t, 'audience'); });
    // single words from niche/pitch as last resort fillers
    nicheParts.forEach(function (p) { content(p).forEach(function (w) { add(w, 'niche'); }); });
    return cands;
  }

  function fillKeywords(input) {
    var skipTitle = !!input.skipTitleWords;
    var titleWords = new Set(content(input.title).map(stem));
    var cands = candidatePhrases(input);
    var used = new Set();      // stems already used in any slot
    var usedPhrases = new Set();
    var slots = [];
    function ok(c) {
      if (usedPhrases.has(c.p)) return false;
      var cw = content(c.p).map(stem);
      if (!cw.length) return false;
      var local = new Set();
      for (var i = 0; i < cw.length; i++) {
        if (used.has(cw[i]) || local.has(cw[i])) return false;
        if (skipTitle && titleWords.has(cw[i])) return false;
        local.add(cw[i]);
      }
      return true;
    }
    function take(c) {
      content(c.p).map(stem).forEach(function (w) { used.add(w); });
      usedPhrases.add(c.p);
    }
    for (var s = 0; s < KEYWORD_SLOTS; s++) {
      var text = '', found = false;
      for (var i = 0; i < cands.length; i++) {
        if (ok(cands[i])) { text = cands[i].p; take(cands[i]); found = true; break; }
      }
      if (found) {
        for (var j = 0; j < cands.length; j++) {
          if (!ok(cands[j])) continue;
          var next = text + ' ' + cands[j].p;
          if (bytes(next) <= KEYWORD_BYTE_LIMIT) { text = next; take(cands[j]); } else break;
        }
      }
      slots.push({ text: text, bytes: bytes(text) });
    }
    return slots;
  }

  /* ---------- description ---------- */
  function esc(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

  function inline(s) {
    s = esc(s);
    s = s.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
    s = s.replace(/(^|[^*])\*([^*\s][^*]*)\*(?!\*)/g, '$1<i>$2</i>');
    return s;
  }

  function buildDescription(input) {
    var raw = String(input.pitch || '').replace(/\r/g, '').replace(/[\u200B-\u200F\u2028\u2029\u202A-\u202E\u2060\uFEFF\u00A0]/g, ' ').replace(/[<>]/g, '');
    var blocks = raw.split(/\n{2,}/).map(function (b) { return b.trim(); }).filter(Boolean);
    var html = [];
    blocks.forEach(function (b) {
      var lines = b.split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
      var para = [], list = [];
      function flushP() { if (para.length) { html.push('<p>' + para.map(function (l) { return inline(l.replace(/\s+/g, ' ')); }).join('<br>') + '</p>'); para = []; } }
      function flushL() { if (list.length) { html.push('<ul>' + list.map(function (l) { return '<li>' + inline(l) + '</li>'; }).join('') + '</ul>'); list = []; } }
      lines.forEach(function (l) {
        if (/^[-*•]\s+/.test(l)) { flushP(); list.push(l.replace(/^[-*•]\s+/, '')); }
        else if (/^#{1,3}\s+/.test(l)) { flushP(); flushL(); html.push('<h4>' + inline(l.replace(/^#{1,3}\s+/, '')) + '</h4>'); }
        else { flushL(); para.push(l); }
      });
      flushP(); flushL();
    });
    var out = html.join('\n');
    var warnings = [];
    if (/https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|co)\b/i.test(raw)) warnings.push('Contains a website address. KDP does not allow URLs in descriptions.');
    if (/[\w.+-]+@[\w-]+\.[\w.]+/.test(raw)) warnings.push('Contains an email address. KDP does not allow it in descriptions.');
    if (/\+?\d[\d\s().-]{8,}\d/.test(raw)) warnings.push('Looks like it contains a phone number. Not allowed in descriptions.');
    var bh = bannedHits(raw).filter(function (w) { return w !== 'new' && w !== 'ku'; });
    if (bh.length) warnings.push('Contains promo or ranking wording (' + bh.join(', ') + '). KDP bans advertising, sales rank and similar claims.');
    if (/\b(reviews?|testimonials?|five stars?|5 stars?)\b/i.test(raw)) warnings.push('Mentions reviews or stars. KDP does not allow reviews, quotes or requests for reviews in the description.');
    if (/\$\s?\d|\b\d+\s?%\s?off\b|\blimited time\b|\btoday only\b/i.test(raw)) warnings.push('Looks like price or time-limited wording. KDP does not allow price or time-sensitive info.');
    if (/<|>/.test(String(input.pitch || ''))) warnings.push('Angle brackets were removed from your text so stray "<" or ">" cannot break the description.');
    return { html: out, chars: out.length, warnings: warnings, over: out.length > DESC_CHAR_LIMIT };
  }

  function run(input) {
    input = {
      title: clean(input.title), pitch: String(input.pitch || ''), niche: clean(input.niche),
      type: input.type, audience: input.audience || '', skipTitleWords: !!input.skipTitleWords
    };
    var thin = thinCheck(input);
    var res = { input: input, thin: thin, notes: [] };
    var bh = bannedHits([input.title, input.niche].join(' '));
    if (bh.length) res.notes.push('Your title/niche contains "' + bh.join('", "') + '". Those words were left out of the keywords because KDP does not allow promo or sales-rank wording in keywords.');
    res.tooThin = thin.titleCount < 2 && thin.count < 4;
    if (res.tooThin) {
      res.categories = []; res.keywords = []; res.description = null;
      return res;
    }
    res.categories = suggestCategories(input);
    res.keywords = fillKeywords(input);
    res.description = input.pitch.trim() ? buildDescription(input) : null;
    return res;
  }

  var api = { run: run, bytes: bytes, TYPES: TYPES, AUDIENCES: AUDIENCES, KEYWORD_BYTE_LIMIT: KEYWORD_BYTE_LIMIT, KEYWORD_SLOTS: KEYWORD_SLOTS, DESC_CHAR_LIMIT: DESC_CHAR_LIMIT };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.KDPEngine = api;
})(typeof window !== 'undefined' ? window : this);
