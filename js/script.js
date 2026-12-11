const margin = { top: 28, right: 24, bottom: 56, left: 64 };
const width = 820 - margin.left - margin.right;
const height = 520 - margin.top - margin.bottom;

const valueFormat = d3.format(".3f");
const rFormat = d3.format(".2f");

const factors = [
    {
        id: "social",
        column: "Explained by: Social support",
        label: "Social support",
        blurb: "The share of people who say they have relatives or friends they can count on if they are in trouble."
    },
    {
        id: "gdp",
        column: "Explained by: Log GDP per capita",
        label: "Log GDP per capita",
        blurb: "Income per person, adjusted for local prices and then logged, so extra income counts for less as a country gets richer."
    },
    {
        id: "health",
        column: "Explained by: Healthy life expectancy",
        label: "Healthy life expectancy",
        blurb: "How many years of healthy life a newborn can expect."
    },
    {
        id: "freedom",
        column: "Explained by: Freedom to make life choices",
        label: "Freedom to make life choices",
        blurb: "The share of people satisfied with their freedom to choose what they do with their lives."
    },
    {
        id: "generosity",
        column: "Explained by: Generosity",
        label: "Generosity",
        blurb: "How often people donated to charity in the past month, beyond what the country’s income would predict."
    },
    {
        id: "corruption",
        column: "Explained by: Perceptions of corruption",
        label: "Perceptions of corruption",
        blurb: "How widely people say corruption is spread in government and business. A country farther right is seen as less corrupt, and that lower corruption contributes more ladder points."
    }
];

const svg = d3.select("#vis")
    .append("svg")
    .attr("viewBox", `0 0 ${width + margin.left + margin.right} ${height + margin.top + margin.bottom}`)
    .attr("role", "img")
    .attr("aria-label", "Scatter plot of happiness rank versus a selected factor");

const chart = svg.append("g")
    .attr("transform", `translate(${margin.left},${margin.top})`);

chart.append("defs")
    .append("clipPath")
    .attr("id", "plot-clip")
    .append("rect")
    .attr("width", width)
    .attr("height", height);

const grid = chart.append("g").attr("class", "grid");

const xAxisG = chart.append("g")
    .attr("class", "x-axis")
    .attr("transform", `translate(0,${height})`);

const yAxisG = chart.append("g")
    .attr("class", "y-axis");

const xLabel = chart.append("text")
    .attr("class", "axis-label")
    .attr("x", width / 2)
    .attr("y", height + 42)
    .attr("text-anchor", "middle");

chart.append("text")
    .attr("class", "axis-label")
    .attr("transform", "rotate(-90)")
    .attr("x", -height / 2)
    .attr("y", -46)
    .attr("text-anchor", "middle")
    .text("Happiness rank (1 = happiest)");

const plot = chart.append("g").attr("clip-path", "url(#plot-clip)");
const trend = plot.append("line").attr("class", "trend");
const labels = chart.append("g").attr("class", "labels");
const dots = plot.append("g");
const highlight = plot.append("circle")
    .attr("class", "highlight")
    .attr("r", 8)
    .style("display", "none");

const rGroup = chart.append("g").attr("transform", "translate(8,4)");
const rBg = rGroup.append("rect").attr("class", "r-label-bg").attr("rx", 3);
const rLabel = rGroup.append("text")
    .attr("class", "r-label")
    .attr("x", 6)
    .attr("y", 16);

const overlay = chart.append("rect")
    .attr("width", width)
    .attr("height", height)
    .attr("fill", "none")
    .attr("pointer-events", "all");

const tooltip = d3.select("#tooltip");
const summary = d3.select("#summary");
const yearSelect = d3.select("#year");
const factorSelect = d3.select("#factor");
const factorNotes = d3.select("#factor-notes");
const detailTitle = d3.select("#detail-title");
let selectedCountry = null;

const dMargin = { top: 10, right: 24, bottom: 36, left: 190 };
const dWidth = 820 - dMargin.left - dMargin.right;
const dHeight = 250 - dMargin.top - dMargin.bottom;

const detailSvg = d3.select("#detail")
    .append("svg")
    .attr("viewBox", `0 0 ${dWidth + dMargin.left + dMargin.right} ${dHeight + dMargin.top + dMargin.bottom}`)
    .attr("role", "img")
    .attr("aria-label", "Bar chart of the six factors for the selected country");

const detail = detailSvg.append("g")
    .attr("transform", `translate(${dMargin.left},${dMargin.top})`);

const dx = d3.scaleLinear().range([0, dWidth]);
const dy = d3.scaleBand()
    .domain(factors.map((f) => f.id))
    .range([0, dHeight])
    .padding(0.25);

const color = d3.scaleDiverging((t) => d3.interpolatePuOr(1 - t)).clamp(true);
const dotColor = (d) => d.residual == null ? "#999" : color(d.residual);

const dxAxisG = detail.append("g")
    .attr("class", "x-axis")
    .attr("transform", `translate(0,${dHeight})`);

detail.append("g")
    .attr("class", "y-axis")
    .call(d3.axisLeft(dy).tickFormat((id) => factors.find((f) => f.id === id).label));

detail.append("text")
    .attr("class", "axis-label")
    .attr("x", dWidth / 2)
    .attr("y", dHeight + 32)
    .attr("text-anchor", "middle")
    .text("Ladder points explained (tick = world average)");

factorNotes.selectAll("p")
    .data(factors)
    .join("p")
    .attr("class", "factor-note")
    .html((d) => `<strong>${d.label}.</strong> ${d.blurb}`);

const xScale = d3.scaleLinear().range([12, width - 12]);
const yScale = d3.scaleLinear().range([12, height - 12]);

let byYear = new Map();
let allRows = [];
let current = [];
let delaunay = null;
let activeFactor = factors[0];

function factorName(factor) {
    return factor.label.charAt(0).toLowerCase() + factor.label.slice(1);
}

function fit(data, factor) {
    const xMean = d3.mean(data, (d) => d[factor.id]);
    const yMean = d3.mean(data, (d) => d.rank);
    let sxx = 0;
    let syy = 0;
    let sxy = 0;
    for (const d of data) {
        const diffX = d[factor.id] - xMean;
        const diffY = d.rank - yMean;
        sxx += diffX * diffX;
        syy += diffY * diffY;
        sxy += diffX * diffY;
    }
    if (sxx === 0 || syy === 0) {
        return { slope: 0, intercept: yMean, r: 0, n: data.length };
    }
    const slope = sxy / sxx;
    return {
        slope,
        intercept: yMean - slope * xMean,
        r: sxy / Math.sqrt(sxx * syy),
        n: data.length
    };
}

function signed(value) {
    const text = rFormat(Math.abs(value));
    return value < 0 ? `−${text}` : text;
}

function placeR(text) {
    rLabel.text(text);
    const box = rLabel.node().getBBox();
    rBg
        .attr("x", box.x - 4)
        .attr("y", box.y - 3)
        .attr("width", box.width + 8)
        .attr("height", box.height + 6);
}

function nearestCountry(event) {
    if (!delaunay || current.length === 0) return null;
    const [mx, my] = d3.pointer(event);
    return current[delaunay.find(mx, my)];
}

const mapWidth = 820;
const mapHeight = 440;
const mapSvg = d3.select("#map")
    .append("svg")
    .attr("viewBox", `0 0 ${mapWidth} ${mapHeight}`)
    .attr("role", "img")
    .attr("aria-label", "Choropleth of happiness rank by country");
const projection = d3.geoNaturalEarth1();
const geoPath = d3.geoPath(projection);
const rankColor = d3.scaleSequential((t) => d3.interpolateBlues(0.22 + 0.78 * t));
let rankById = new Map();

function countryId(feature) {
    return String(+feature.id);
}

function initMap(topology) {
    const features = topojson.feature(topology, topology.objects.countries).features
        .filter((feature) => countryId(feature) !== "10");
    projection.fitExtent([[8, 8], [mapWidth - 8, mapHeight - 8]], {
        type: "FeatureCollection",
        features
    });

    mapSvg.append("path")
        .datum({ type: "Sphere" })
        .attr("class", "map-sphere")
        .attr("d", geoPath);

    mapSvg.append("g")
        .selectAll("path")
        .data(features)
        .join("path")
        .attr("class", "map-country")
        .attr("data-id", countryId)
        .attr("d", geoPath)
        .on("mousemove", (event, feature) => {
            const row = rankById.get(countryId(feature));
            if (!row) {
                tooltip.style("display", "none");
                return;
            }
            tooltip
                .style("display", "block")
                .html(
                    `<strong>${row.country}</strong><br>` +
                    `Rank ${row.rank}` + (row.score != null ? ` (score ${row.score.toFixed(2)})` : "")
                );
            const tipWidth = tooltip.node().offsetWidth;
            const left = event.pageX + 12 + tipWidth > window.innerWidth ? event.pageX - tipWidth - 12 : event.pageX + 12;
            tooltip.style("left", `${left}px`).style("top", `${event.pageY + 12}px`);
        })
        .on("mouseleave", () => tooltip.style("display", "none"))
        .on("click", (event, feature) => {
            const row = rankById.get(countryId(feature));
            if (!row) return;
            selectedCountry = row.country === selectedCountry ? null : row.country;
            renderDetail();
        });

    d3.select("#rank-bar").style("background",
        `linear-gradient(to right, ${d3.range(0, 1.01, 0.1).map((t) => rankColor.interpolator()(1 - t)).join(",")})`);
}

function renderMap() {
    if (mapSvg.select(".map-country").empty()) return;
    const year = +yearSelect.property("value");
    const rows = byYear.get(year) || [];
    rankById = new Map();
    for (const row of rows) {
        const id = countryIds[row.country];
        if (id) rankById.set(id, row);
    }
    rankColor.domain([d3.max(rows, (d) => d.rank) || 1, 1]);
    mapSvg.selectAll(".map-country")
        .classed("ranked", (feature) => rankById.has(countryId(feature)))
        .classed("selected", (feature) => {
            const row = rankById.get(countryId(feature));
            return Boolean(row && row.country === selectedCountry);
        })
        .transition().duration(400)
        .style("fill", (feature) => {
            const row = rankById.get(countryId(feature));
            return row ? rankColor(row.rank) : "#e6e6e6";
        });
    mapSvg.selectAll(".map-country.selected").raise();
    mapSvg.attr("aria-label",
        `Choropleth of happiness rank by country in ${year}. Darker blue is a better rank.`);
}

function renderDetail() {
    renderMap();
    const year = +yearSelect.property("value");
    const rows = byYear.get(year) || [];
    const country = rows.find((d) => d.country === selectedCountry);

    dots.selectAll("circle")
        .classed("selected", (d) => d.country === selectedCountry)
        .filter(".selected").raise();

    if (!country) {
        detailTitle.text("Click a country to see its breakdown");
        detail.selectAll(".bar, .avg").remove();
        return;
    }

    const avg = new Map(factors.map((f) => [f.id, d3.mean(rows, (d) => d[f.id])]));
    detailTitle.text(`${country.country} in ${year}: rank ${country.rank}`);

    detail.selectAll(".bar")
        .data(factors, (f) => f.id)
        .join("rect")
        .attr("class", "bar")
        .classed("active", (f) => f.id === activeFactor.id)
        .attr("y", (f) => dy(f.id))
        .attr("height", dy.bandwidth())
        .attr("x", 0)
        .transition().duration(400)
        .attr("width", (f) => dx(Math.max(0, country[f.id] ?? 0)));

    detail.selectAll(".avg")
        .data(factors, (f) => f.id)
        .join("line")
        .attr("class", "avg")
        .attr("y1", (f) => dy(f.id) - 3)
        .attr("y2", (f) => dy(f.id) + dy.bandwidth() + 3)
        .transition().duration(400)
        .attr("x1", (f) => dx(avg.get(f.id) ?? 0))
        .attr("x2", (f) => dx(avg.get(f.id) ?? 0));
}

function render() {
    const year = +yearSelect.property("value");
    d3.select("#year-label").text(year);
    activeFactor = factors.find((factor) => factor.id === factorSelect.property("value")) || factors[0];
    current = (byYear.get(year) || [])
        .filter((d) => Number.isFinite(d[activeFactor.id]))
        .sort((a, b) => a.rank - b.rank);
    highlight.style("display", "none");
    tooltip.style("display", "none");
    xLabel.text(`${activeFactor.label} (ladder points explained)`);
    factorNotes.selectAll(".factor-note")
        .classed("active", (d) => d.id === activeFactor.id);

    if (current.length === 0) {
        delaunay = null;
        summary.text(`${year}: no countries have a value for ${factorName(activeFactor)}.`);
        renderDetail();
        return;
    }

    const [min, max] = d3.extent(allRows, (d) => d[activeFactor.id]);
    xScale.domain([min < 0 ? min * 1.06 : 0, max > 0 ? max * 1.06 : 1]);
    yScale.domain([1, d3.max(current, (d) => d.rank)]);

    xAxisG.transition().duration(400).call(d3.axisBottom(xScale).ticks(6));
    yAxisG.transition().duration(400).call(d3.axisLeft(yScale).ticks(8).tickFormat(d3.format("d")));

    grid.selectAll("line")
        .data(yScale.ticks(8))
        .join("line")
        .attr("x1", 0)
        .attr("x2", width)
        .attr("y1", (d) => yScale(d))
        .attr("y2", (d) => yScale(d));

    const model = fit(current, activeFactor);
    const [x0, x1] = xScale.domain();
    trend.transition().duration(400)
        .attr("x1", xScale(x0))
        .attr("y1", yScale(model.intercept + model.slope * x0))
        .attr("x2", xScale(x1))
        .attr("y2", yScale(model.intercept + model.slope * x1));

    dots.selectAll("circle")
        .data(current, (d) => d.country)
        .join(
            (enter) => enter.append("circle")
                .attr("class", "dot")
                .attr("r", 0)
                .style("fill", dotColor)
                .attr("cx", (d) => xScale(d[activeFactor.id]))
                .attr("cy", (d) => yScale(d.rank))
                .call((enter) => enter.transition().duration(400).style("fill", dotColor).attr("r", 5)),
            (update) => update.call((update) => update.transition().duration(400)
                .style("fill", dotColor)
                .attr("cx", (d) => xScale(d[activeFactor.id]))
                .attr("cy", (d) => yScale(d.rank))
                .attr("r", 5)),
            (exit) => exit.call((exit) => exit.transition().duration(300).attr("r", 0).remove())
        );

    delaunay = d3.Delaunay.from(
        current,
        (d) => xScale(d[activeFactor.id]),
        (d) => yScale(d.rank)
    );

    const extremes = [...current.slice(0, 3), ...current.slice(-3)]; // current is sorted by rank
    labels.selectAll("text")
        .data(extremes, (d) => d.country)
        .join("text")
        .attr("class", "extreme-label")
        .attr("x", (d) => xScale(d[activeFactor.id]))
        .attr("y", (d) => yScale(d.rank) - 9)
        .attr("text-anchor", (d) => {
            const x = xScale(d[activeFactor.id]);
            return x > width * 0.85 ? "end" : x < width * 0.15 ? "start" : "middle";
        })
        .text((d) => d.country);

    const rText = signed(model.r);
    const name = factorName(activeFactor);
    let direction;
    if (Math.abs(model.r) < 0.2) {
        direction = `There is little linear association between ${name} and happiness rank.`;
    } else if (model.r < 0) {
        direction = `A larger contribution from ${name} tends to go with a better (lower) happiness rank.`;
    } else {
        direction = `A larger contribution from ${name} tends to go with a worse (higher) happiness rank.`;
    }

    placeR(`Pearson r = ${rText}`);
    const total = (byYear.get(year) || []).length;
    const dropped = total - model.n;
    const note = dropped > 0 ? ` (${dropped} of ${total} countries have no value for this factor and are not shown.)` : "";
    summary.text(`${year}: ${model.n} countries. Pearson r = ${rText}. ${direction}${note}`);
    svg.attr("aria-label",
        `Scatter plot of happiness rank versus ${name} in ${year}. Pearson correlation ${rText}. ${direction}`);
    renderDetail();
}

overlay
    .on("mousemove", (event) => {
        if (!delaunay || current.length === 0) return;
        const d = nearestCountry(event);
        if (!d) return;
        highlight
            .style("display", null)
            .attr("cx", xScale(d[activeFactor.id]))
            .attr("cy", yScale(d.rank));
        tooltip
            .style("display", "block")
            .html(
                `<strong>${d.country}</strong><br>` +
                `Rank ${d.rank}` + (d.score != null ? ` (score ${d.score.toFixed(2)})` : "") + `<br>` +
                `${activeFactor.label} ${valueFormat(d[activeFactor.id])}`
            );
        const tw = tooltip.node().offsetWidth;
        const left = event.pageX + 12 + tw > window.innerWidth ? event.pageX - tw - 12 : event.pageX + 12;
        tooltip.style("left", `${left}px`).style("top", `${event.pageY + 12}px`);
    })
    .on("mouseleave", () => {
        highlight.style("display", "none");
        tooltip.style("display", "none");
    })
    .on("click", (event) => {
        const d = nearestCountry(event);
        if (!d) return;
        selectedCountry = d.country === selectedCountry ? null : d.country; // click again to deselect
        renderDetail();
    });

function readFactor(row, column) {
    const raw = row[column];
    if (raw === undefined || raw === "") return null;
    const value = +raw;
    return Number.isFinite(value) ? value : null;
}

const playBtn = d3.select("#play");
let timer = null;

function stopPlaying() {
    if (timer) { timer.stop(); timer = null; }
    playBtn.text("▶ Play");
}

function startPlaying() {
    const min = +yearSelect.attr("min");
    const max = +yearSelect.attr("max");
    if (+yearSelect.property("value") >= max) yearSelect.property("value", min); // restart from the beginning
    render();
    playBtn.text("⏸ Pause");
    timer = d3.interval(() => {
        const next = +yearSelect.property("value") + 1;
        if (next > max) { stopPlaying(); return; }
        yearSelect.property("value", next);
        render();
    }, 1400);
}

playBtn.on("click", () => (timer ? stopPlaying() : startPlaying()));

d3.selectAll(".try-this button").on("click", function () {
    stopPlaying();
    factorSelect.property("value", this.dataset.factor);
    yearSelect.property("value", this.dataset.year);
    render();
});

Promise.all([
    d3.csv("data/WHR26_Data_Figure_2.1.csv", (row) => {
    const record = {
        year: +row.Year,
        rank: +row.Rank,
        country: row["Country name"]
    };
    record.score = readFactor(row, "Life evaluation (3-year average)");
    record.residual = readFactor(row, "Dystopia + residual");
    record.lower = readFactor(row, "Lower whisker");
    record.upper = readFactor(row, "Upper whisker");
    if (!Number.isFinite(record.year) || !Number.isFinite(record.rank) || !record.country) return null;
    for (const factor of factors) {
        record[factor.id] = readFactor(row, factor.column);
    }
    return record;
    }),
    d3.json("data/countries-50m.json")
]).then(([rows, topology]) => {
    initMap(topology);
    const data = rows.filter((d) => d && factors.some((factor) => Number.isFinite(d[factor.id])));
    byYear = d3.group(data, (d) => d.year);
    allRows = data;
    const years = Array.from(byYear.keys()).sort(d3.ascending);

    factorSelect.selectAll("option")
        .data(factors)
        .join("option")
        .attr("value", (d) => d.id)
        .property("selected", (d) => d.id === "social")
        .text((d) => d.label);

    yearSelect
        .attr("min", years[0])
        .attr("max", years[years.length - 1])
        .attr("step", 1)
        .property("value", years[years.length - 1]); 
    playBtn.property("disabled", false);


    dx.domain([0, d3.max(data, (d) => d3.max(factors, (f) => d[f.id])) * 1.05]);
    
    
    const resid = data.map((d) => d.residual).filter(Number.isFinite).sort(d3.ascending);
    color.domain([d3.quantile(resid, 0.05), d3.median(resid), d3.quantile(resid, 0.95)]);

    d3.select("#color-bar").style("background",
        `linear-gradient(to right, ${d3.range(0, 1.01, 0.1).map((t) => color.interpolator()(t)).join(",")})`);

    dxAxisG.call(d3.axisBottom(dx).ticks(6));
    factorSelect.on("change", render);
    yearSelect.on("input", () => { stopPlaying(); render(); }); 
    render();
}).catch((error) => {
    summary.text("Could not load the World Happiness Report file or the country map.");
    console.error(error);
});
