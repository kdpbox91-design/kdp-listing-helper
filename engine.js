/* KDP Listing Helper engine. Pure functions, no network, no Amazon data.
   Everything is derived from the user's own input plus the fixed rules below. */
(function (root) {
  'use strict';

  var KEYWORD_SLOTS = 7;
  var KEYWORD_BYTE_LIMIT = 50; // commonly reported per-slot limit; verify in the KDP editor
  var DESC_CHAR_LIMIT = 4000;  // commonly cited; counts HTML tags too; verify in the KDP editor

  var STOP = new Set('a an and are as at be but by for from has have how i in into is it its of on or our so that the their this to up we with you your your\'s my me his her them than then these those who what when where which will can not no yes do does did if about over under she he they them him hers us their theirs through without into around before after until because while though still even again always never often sometimes most many much more less least own same other another each every any some all both either neither per via across along behind beyond between among during since upon toward towards within just also very really'.split(' '));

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
    activity: ['{n} puzzle book', 'brain games', 'large print puzzles', 'relaxing hobby gift', 'travel activity book', 'solutions included', 'rainy day activity'],
    journal: ['{n} journal', 'guided prompts notebook', 'lined pages', 'daily reflection', 'self care gift', 'writing diary', 'prompt journal'],
    planner: ['{n} planner', 'undated organizer', 'goal tracker', 'weekly schedule', 'log book tracker', 'productivity gift', 'habit tracker'],
    kids: ['{n} picture book', 'bedtime story', 'read aloud', 'early reader', 'gift for children', 'illustrated story', 'learning fun'],
    fiction: ['{n} novel', '{n} fiction', 'clean read', 'page turner', 'series starter', 'standalone story', 'ebook novel'],
    nonfiction: ['{n} guide', '{n} for beginners', 'step by step', 'practical tips', 'how to', 'workbook exercises', 'self study'],
    cookbook: ['{n} recipes', '{n} cookbook', 'easy meals', 'meal ideas', 'beginner cooking', 'weeknight dinners', 'healthy eating']
  };

  var AUD_TERMS = {
    adults: ['for adults'],
    teens: ['for teens', 'for teenagers'],
    kids: ['for kids', 'for children'],
    seniors: ['for seniors']
  };

  // Format wording per book type. Combined with a theme and an audience below.
  var FORMATS = {
    coloring: ['coloring book', 'coloring pages', 'art book', 'drawing designs'],
    activity: ['puzzle book', 'activity book', 'brain games book', 'puzzle collection'],
    journal: ['journal', 'guided journal', 'notebook', 'diary'],
    planner: ['planner', 'organizer', 'log book', 'tracker'],
    kids: ['picture book', 'story book', 'read aloud book', 'kids book'],
    fiction: ['novel', 'fiction book', 'story collection', 'series'],
    nonfiction: ['guide', 'handbook', 'how to book', 'workbook'],
    cookbook: ['cookbook', 'recipe book', 'recipe collection', 'cooking guide']
  };

  // Audience wording used in those completions. Gender words are never added here: they are
  // only allowed in if the user's own title, pitch or niche already contains them.
  var AUD_FORMS = {
    adults: ['adults', 'grown ups'],
    teens: ['teens', 'teenagers'],
    kids: ['kids', 'children'],
    seniors: ['seniors']
  };

  function audienceForms(input) {
    var forms = (AUD_FORMS[input.audience] || []).slice();
    var own = ' ' + [input.title, input.pitch, input.niche].join(' ').toLowerCase() + ' ';
    if (/\b(women|woman|girls?|ladies|moms?|mothers?)\b/.test(own) && forms.indexOf('women') === -1) forms.push('women');
    if (/\b(men|man|boys?|guys|dads?|fathers?)\b/.test(own) && forms.indexOf('men') === -1) forms.push('men');
    return forms;
  }

  // Joining words that are fine inside a phrase, and number words that are not.
  var CONNECT = new Set(['and', 'of', 'for', 'with', 'in', 'to', 'at', 'on']);
  var NUMWORD = new Set('one two three four five six seven eight nine ten eleven twelve twenty thirty forty fifty hundred thousand'.split(' '));

  // Words that make a run of text read like a sentence instead of a keyword phrase.
  var NONKEY = new Set('made make makes making find finds found will would can could should dive into inside printed print prints every each your you so without own get gets got look looks feel feels include includes included help helps use uses using contain contains perfect ideal great amazing prove proves learn learns discover discovers want wants need needs know knows think thinks keep keeps give gives take takes bring brings become becomes turn turns start starts begin begins live lives enjoy enjoys explore explores practice practices improve improves build builds create creates master masters unlock unlocks boost boosts grow grows add adds shows show tells tell says say reads read writes write draws draw plays play works work holds hold comes come goes go put puts seems seem covers cover features feature offers offer provides provide delivers deliver full whole entire good few driven'.split(' '));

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

  /* Word runs taken from what the user actually wrote. A run is kept only when it
     reads like a keyword phrase: stopwords trimmed off the ends, no verbs, pronouns
     or numbers inside, and never joined across a line or sentence break. */
  function phraseRuns(text, sizes, proseSizes) {
    var out = [], seen = {};
    String(text || '').split(/[\n.;:!?•,]+/).forEach(function (line) {
      var toks = (line.toLowerCase().match(/[a-z0-9][a-z0-9'’-]*/g) || []);
      var bullet = /^\s*[-*•]\s/.test(line);
      (bullet || !proseSizes ? sizes : proseSizes).forEach(function (n) {
        for (var i = 0; i + n <= toks.length; i++) {
          var arr = toks.slice(i, i + n), hits = 0, good = true;
          while (arr.length && STOP.has(arr[0])) arr.shift();
          while (arr.length && STOP.has(arr[arr.length - 1])) arr.pop();
          if (arr.length !== n) continue;
          for (var j = 0; j < arr.length; j++) {
            var w = arr[j];
            if (CONNECT.has(w)) continue;
            if (STOP.has(w) || NONKEY.has(w) || NUMWORD.has(w) || /^[0-9]/.test(w)) { good = false; break; }
            hits++;
          }
          if (!good || hits < 2) continue;
          var p = arr.join(' ');
          if (seen[p]) continue;
          seen[p] = 1; out.push(p);
        }
      });
    });
    return out;
  }

  // Subject phrases from the user's own title and niche, used to build completions.
  function themeSeeds(input) {
    var out = [], seen = {};
    function push(p) {
      p = clean(p).toLowerCase().replace(/[^a-z0-9' -]/g, ' ').replace(/\s+/g, ' ').trim();
      var cw = content(p);
      if (!cw.length || cw.length > 4 || seen[p]) return;
      seen[p] = 1; out.push(p);
    }
    String(input.niche || '').split(/[,;\n|]+/).map(clean).filter(Boolean).forEach(push);
    String(input.title || '').split(/[:\-–—|,]+/).map(clean).filter(Boolean).forEach(function (seg) {
      if (content(seg).length <= 4) push(seg);
      phraseRuns(seg, [2]).forEach(push);
    });
    return out;
  }

  // Audience + format + theme wording for the chosen book type.
  function completions(type, themes, aud) {
    var fs = FORMATS[type] || [], as = aud || [], out = [];
    var th = themes.slice(0, 5);
    th.forEach(function (t) { fs.forEach(function (f) { out.push(t + ' ' + f); }); });
    fs.forEach(function (f) { as.forEach(function (a) { out.push(f + ' for ' + a); }); });
    th.slice(0, 3).forEach(function (t) {
      fs.slice(0, 2).forEach(function (f) {
        as.slice(0, 2).forEach(function (a) { out.push(t + ' ' + f + ' for ' + a); });
      });
    });
    return out;
  }

  // How much a phrase is trusted, by where it came from. Weak fragments fill last.
  var SRC_SCORE = { title: 10, niche: 9, bullet: 8, pitch: 7, type: 6, audience: 5, word: 2 };

  function candidatePhrases(input) {
    var cands = [], seen = {};
    function add(p, src) {
      var raw = clean(p).toLowerCase().replace(/[^a-z0-9' -]/g, ' ').replace(/\s+/g, ' ').trim();
      p = stripBanned(raw);
      if (p !== raw) { // a banned word was cut out: drop any stopword left dangling
        var toks = p.split(' ');
        while (toks.length && STOP.has(toks[0])) toks.shift();
        while (toks.length && STOP.has(toks[toks.length - 1])) toks.pop();
        p = toks.join(' ');
      }
      if (!p || content(p).length === 0) return;
      if (bytes(p) > KEYWORD_BYTE_LIMIT) return;
      var score = SRC_SCORE[src] || 3;
      if (seen[p] != null) { if (score > cands[seen[p]].score) cands[seen[p]].score = score; return; }
      seen[p] = cands.length;
      cands.push({ p: p, src: src, score: score });
    }
    var nicheParts = String(input.niche || '').split(/[,;\n|]+/).map(clean).filter(Boolean);
    var themes = themeSeeds(input);
    // title: whole segments, then the shorter runs inside them
    String(input.title || '').split(/[:\-–—|,]+/).map(clean).filter(Boolean).forEach(function (seg) {
      if (words(seg).length <= 6) add(seg, 'title');
      phraseRuns(seg, [3, 2]).forEach(function (g) { add(g, 'title'); });
    });
    // niche phrases
    nicheParts.forEach(function (p) { add(p, 'niche'); });
    // the pitch: bullet lines and short runs, in the order they were written
    var bulletLine = /^\s*[-*•]\s/;
    String(input.pitch || '').split(/[\n.;:!?•]+/).forEach(function (line) {
      var bullet = bulletLine.test(line);
      phraseRuns(line, [3, 2], [2]).forEach(function (p) { add(p, bullet ? 'bullet' : 'pitch'); });
    });
    // completions for this book type: theme + format + audience
    completions(input.type, themes, audienceForms(input)).forEach(function (p) { add(p, 'type'); });
    // generic wording for the book type
    var n = nicheParts[0] || content(input.title).slice(0, 2).join(' ');
    (POOL[input.type] || []).forEach(function (t) {
      add(t.replace('{n}', n).replace(/\s+/g, ' '), 'type');
    });
    (AUD_TERMS[input.audience] || []).forEach(function (t) { add(t, 'audience'); });
    // single words from the user's own text, as a last resort
    nicheParts.forEach(function (p) { content(p).forEach(function (w) { add(w, 'word'); }); });
    // a lone word only counts when the title or niche already names it
    var named = new Set(content([input.title, input.niche].join(' ')).map(stem));
    content(input.pitch || '').forEach(function (w) {
      if (NONKEY.has(w) || NUMWORD.has(w) || /^[0-9]/.test(w)) return;
      if (!named.has(stem(w))) return;
      add(w, 'word');
    });
    cands.sort(function (a, b) { return b.score - a.score; });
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
    function pick(minWords) {
      for (var i = 0; i < cands.length; i++) {
        if (content(cands[i].p).length < minWords) continue;
        if (!ok(cands[i])) continue;
        return cands[i];
      }
      return null;
    }
    // first pass: one real phrase per slot, so the vocabulary spreads over all seven
    for (var s = 0; s < KEYWORD_SLOTS; s++) {
      var c = pick(2), text = '';
      if (c) { text = c.p; take(c); }
      slots.push({ text: text, bytes: bytes(text) });
    }
    // second pass: only where a slot is still empty, pack single words the user wrote
    for (var k = 0; k < slots.length; k++) {
      if (slots[k].text) continue;
      for (var m = 0; m < cands.length; m++) {
        if (content(cands[m].p).length !== 1) continue;
        if (!ok(cands[m])) continue;
        var joined = slots[k].text ? slots[k].text + ' ' + cands[m].p : cands[m].p;
        if (bytes(joined) <= KEYWORD_BYTE_LIMIT) { slots[k].text = joined; take(cands[m]); m = -1; }
      }
    }
    // third pass: use up leftover phrases that still fit, without repeating a word
    for (var j2 = 0; j2 < slots.length; j2++) {
      if (!slots[j2].text) continue;
      for (var n = 0; n < cands.length; n++) {
        if (content(cands[n].p).length < 2) continue; // never pad a slot with a lone word
        if (cands[n].score < 7) continue;              // only the user's own words fill extra room
        if (!ok(cands[n])) continue;
        var next = slots[j2].text + ' ' + cands[n].p;
        if (bytes(next) <= KEYWORD_BYTE_LIMIT) { slots[j2].text = next; take(cands[n]); n = -1; }
      }
    }
    for (var q = 0; q < slots.length; q++) slots[q].bytes = bytes(slots[q].text);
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
