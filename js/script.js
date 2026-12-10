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

factorNotes.selectAll("p")
    .data(factors)
    .join("p")
    .attr("class", "factor-note")
    .html((d) => `<strong>${d.label}.</strong> ${d.blurb}`);

const xScale = d3.scaleLinear().range([0, width]);
const yScale = d3.scaleLinear().range([0, height]);

let byYear = new Map();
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
        const dx = d[factor.id] - xMean;
        const dy = d.rank - yMean;
        sxx += dx * dx;
        syy += dy * dy;
        sxy += dx * dy;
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

function render() {
    const year = +yearSelect.property("value");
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
        return;
    }

    const min = d3.min(current, (d) => d[activeFactor.id]);
    const max = d3.max(current, (d) => d[activeFactor.id]);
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
                .attr("cx", (d) => xScale(d[activeFactor.id]))
                .attr("cy", (d) => yScale(d.rank))
                .call((enter) => enter.transition().duration(400).attr("r", 5)),
            (update) => update.call((update) => update.transition().duration(400)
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
    summary.text(`${year}: ${model.n} countries. Pearson r = ${rText}. ${direction}`);
    svg.attr("aria-label",
        `Scatter plot of happiness rank versus ${name} in ${year}. Pearson correlation ${rText}. ${direction}`);
}

overlay
    .on("mousemove", (event) => {
        if (!delaunay || current.length === 0) return;
        const [mx, my] = d3.pointer(event);
        const d = current[delaunay.find(mx, my)];
        highlight
            .style("display", null)
            .attr("cx", xScale(d[activeFactor.id]))
            .attr("cy", yScale(d.rank));
        tooltip
            .style("display", "block")
            .style("left", `${event.pageX + 12}px`)
            .style("top", `${event.pageY + 12}px`)
            .html(
                `<strong>${d.country}</strong><br>` +
                `Rank ${d.rank}<br>` +
                `${activeFactor.label} ${valueFormat(d[activeFactor.id])}`
            );
    })
    .on("mouseleave", () => {
        highlight.style("display", "none");
        tooltip.style("display", "none");
    });

function readFactor(row, column) {
    const raw = row[column];
    if (raw === undefined || raw === "") return null;
    const value = +raw;
    return Number.isFinite(value) ? value : null;
}

d3.csv("data/WHR26_Data_Figure_2.1.csv", (row) => {
    const record = {
        year: +row.Year,
        rank: +row.Rank,
        country: row["Country name"]
    };
    if (!Number.isFinite(record.year) || !Number.isFinite(record.rank) || !record.country) return null;
    for (const factor of factors) {
        record[factor.id] = readFactor(row, factor.column);
    }
    return record;
}).then((rows) => {
    const data = rows.filter((d) => d && factors.some((factor) => Number.isFinite(d[factor.id])));
    byYear = d3.group(data, (d) => d.year);
    const years = Array.from(byYear.keys()).sort((a, b) => b - a);

    factorSelect.selectAll("option")
        .data(factors)
        .join("option")
        .attr("value", (d) => d.id)
        .property("selected", (d) => d.id === "social")
        .text((d) => d.label);

    yearSelect.selectAll("option")
        .data(years)
        .join("option")
        .attr("value", (d) => d)
        .text((d) => d);

    factorSelect.on("change", render);
    yearSelect.on("change", render);
    render();
}).catch((error) => {
    summary.text("Could not load the World Happiness Report file.");
    console.error(error);
});
