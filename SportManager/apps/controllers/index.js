const express = require("express");
const router = express.Router();
const fs = require("fs");
const path = require("path");
const multer = require('multer');

// Đường dẫn đến file Database
const dbPath = path.join(__dirname, "../../data/tournaments.json");

// --- CẤU HÌNH MULTER (UPLOAD ẢNH) ---
const storage = multer.diskStorage({
    destination: function (req, file, cb) { cb(null, 'public/images/') },
    filename: function (req, file, cb) { cb(null, Date.now() + '-' + file.originalname) }
})
const upload = multer({ storage: storage });

// --- MIDDLEWARE BẢO VỆ (CHECK LOGIN) ---
const checkAuth = (req, res, next) => {
    if (req.session.user) {
        next(); // Đã đăng nhập -> Cho qua
    } else {
        res.redirect('/login'); // Chưa đăng nhập -> Đá về login
    }
};

// --- CÁC HÀM HỖ TRỢ (HELPER FUNCTIONS) ---

function getTournaments() {
    try { const data = fs.readFileSync(dbPath, "utf-8"); return JSON.parse(data); } 
    catch (err) { return []; }
}

function saveTournaments(data) {
    fs.writeFileSync(dbPath, JSON.stringify(data, null, 2), "utf-8");
}

// Tạo Bracket (Sơ đồ thi đấu)
function generateBracketData(numTeams) {
    let teamPairs = [];
    for (let i = 1; i <= numTeams; i += 2) {
        teamPairs.push(["Đội " + i, "Đội " + (i + 1)]);
    }
    let results = [];
    let matchCount = numTeams / 2;
    while (matchCount >= 1) {
        let roundMatches = [];
        for (let i = 0; i < matchCount; i++) roundMatches.push([null, null]);
        results.push(roundMatches);
        matchCount = matchCount / 2;
    }
    return { teams: teamPairs, results: results };
}

// Thuật toán Round-Robin (Xếp lịch vòng tròn)
function getRoundRobinSchedule(teams) {
    const schedule = [];
    const numTeams = teams.length;
    if (numTeams % 2 !== 0) teams.push(null); 

    const teamCount = teams.length;
    const rounds = teamCount - 1; 
    const half = teamCount / 2;
    let groupTeams = [...teams]; 

    for (let round = 0; round < rounds; round++) {
        const roundMatches = [];
        for (let i = 0; i < half; i++) {
            const team1 = groupTeams[i];
            const team2 = groupTeams[teamCount - 1 - i];
            if (team1 !== null && team2 !== null) {
                roundMatches.push({ t1: team1, t2: team2 });
            }
        }
        schedule.push(roundMatches);
        groupTeams.splice(1, 0, groupTeams.pop());
    }
    return schedule;
}

// Tạo Lịch đấu Vòng Bảng
function generateFixtures(numTeams) {
    const fixtures = [];
    const groups = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
    const teamsPerGroup = 4;
    const numGroups = Math.ceil(numTeams / teamsPerGroup); 
    let globalTeamCount = 1;

    if (numTeams < 4) {
        let groupTeamNames = [];
        for(let k=1; k<=numTeams; k++) groupTeamNames.push("Đội " + k);
        const rounds = getRoundRobinSchedule(groupTeamNames);
        let allMatches = [];
        rounds.forEach((roundMatches, roundIndex) => {
            roundMatches.forEach((match, matchIndex) => {
                allMatches.push({
                    id: `m_${Date.now()}_A_r${roundIndex}_${matchIndex}`,
                    team1: match.t1, team2: match.t2, score1: null, score2: null,
                    scorers1: "", scorers2: "", lineup1: [], lineup2: [], events: [],
                    time: '20:00', date: `Lượt ${roundIndex + 1}`
                });
            });
        });
        fixtures.push({ group: 'Bảng A', matches: allMatches });
        return fixtures;
    }

    for (let i = 0; i < numGroups; i++) {
        const groupName = `Bảng ${groups[i]}`;
        let groupTeamNames = [];
        for(let k=0; k<teamsPerGroup; k++) {
            if (globalTeamCount <= numTeams) groupTeamNames.push("Đội " + (globalTeamCount++));
        }
        if (groupTeamNames.length < 2) break;
        const rounds = getRoundRobinSchedule(groupTeamNames);
        let allMatches = [];
        rounds.forEach((roundMatches, roundIndex) => {
            roundMatches.forEach((match, matchIndex) => {
                allMatches.push({
                    id: `m_${Date.now()}_${i}_r${roundIndex}_${matchIndex}`,
                    team1: match.t1, team2: match.t2, score1: null, score2: null,
                    scorers1: "", scorers2: "", lineup1: [], lineup2: [], events: [],
                    time: '20:00', date: `Lượt ${roundIndex + 1}`
                });
            });
        });
        fixtures.push({ group: groupName, matches: allMatches });
    }
    return fixtures;
}

// Tính BXH
function calculateStandings(fixtures, allTeams) {
    let standings = [];
    if (!fixtures) return [];

    fixtures.forEach(group => {
        let stats = {};
        group.matches.forEach(m => {
            [m.team1, m.team2].forEach(teamName => {
                if (!stats[teamName]) {
                    let logo = 'default.png';
                    if (allTeams) {
                        const found = allTeams.find(t => t.name === teamName);
                        if (found) logo = found.logo;
                    }
                    stats[teamName] = { name: teamName, logo: logo, played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0, gd: 0, points: 0 };
                }
            });

            if (m.score1 !== null && m.score1 !== '' && m.score2 !== null && m.score2 !== '') {
                const s1 = parseInt(m.score1);
                const s2 = parseInt(m.score2);
                const t1 = stats[m.team1];
                const t2 = stats[m.team2];
                if(t1 && t2) {
                    t1.played++; t2.played++;
                    t1.gf += s1; t1.ga += s2; t1.gd = t1.gf - t1.ga;
                    t2.gf += s2; t2.ga += s1; t2.gd = t2.gf - t2.ga;
                    if (s1 > s2) { t1.won++; t1.points += 3; t2.lost++; }
                    else if (s2 > s1) { t2.won++; t2.points += 3; t1.lost++; }
                    else { t1.drawn++; t1.points += 1; t2.drawn++; t2.points += 1; }
                }
            }
        });

        let groupStanding = Object.values(stats);
        groupStanding.sort((a, b) => {
            if (b.points !== a.points) return b.points - a.points;
            if (b.gd !== a.gd) return b.gd - a.gd;
            return b.gf - a.gf;
        });

        standings.push({ groupName: group.group, teams: groupStanding });
    });
    return standings;
}

// Tính Thống Kê (Full Stats)
function calculateTournamentStats(fixtures, allTeams) {
    let players = {}; 

    if (!fixtures) return { goals: [], assists: [], cards: [] };

    fixtures.forEach(group => {
        group.matches.forEach(match => {
            if (match.events && match.events.length > 0) {
                match.events.forEach(e => {
                    let teamName = (e.team == 1) ? match.team1 : match.team2;
                    let key = e.player + "_" + teamName;

                    if (!players[key]) {
                        let teamLogo = 'default.png';
                        if (allTeams) {
                            const t = allTeams.find(tm => tm.name === teamName);
                            if(t) teamLogo = t.logo;
                        }
                        players[key] = {
                            name: e.player, team: teamName, teamLogo: teamLogo,
                            goals: 0, assists: 0, yellow: 0, red: 0
                        };
                    }
                    
                    if (e.type === 'goal') players[key].goals++;
                    if (e.type === 'assist') players[key].assists++;
                    if (e.type === 'yellow') players[key].yellow++;
                    if (e.type === 'red') players[key].red++;
                });
            }
        });
    });

    let allPlayers = Object.values(players);

    let topScorers = allPlayers.filter(p => p.goals > 0).sort((a,b) => b.goals - a.goals).slice(0, 10);
    let topAssists = allPlayers.filter(p => p.assists > 0).sort((a,b) => b.assists - a.assists).slice(0, 10);
    let topCards = allPlayers.filter(p => p.yellow > 0 || p.red > 0).sort((a,b) => (b.red*2 + b.yellow) - (a.red*2 + a.yellow)).slice(0, 10);

    return { goals: topScorers, assists: topAssists, cards: topCards };
}

// ==========================================
// --- KHU VỰC AUTH (ĐĂNG NHẬP) ---
// ==========================================

router.get("/login", (req, res) => {
    res.render("login");
});

router.post("/login", (req, res) => {
    const { username, password } = req.body;
    if (username === "admin" && password === "123456") {
        req.session.user = { username: "admin" };
        res.redirect("/");
    } else {
        res.render("login", { error: "Sai tài khoản hoặc mật khẩu!" });
    }
});

router.get("/logout", (req, res) => {
    req.session.destroy();
    res.redirect("/");
});

// ==========================================
// --- CÁC ROUTE ỨNG DỤNG ---
// ==========================================

router.get("/", (req, res) => {
    const tournaments = getTournaments();
    res.render("index", { listTournaments: tournaments });
});

router.get("/tournament/:id", (req, res) => {
    const id = req.params.id;
    const tournaments = getTournaments();
    const tour = tournaments.find(t => t.id == id);
    if (!tour) return res.send("Không tìm thấy giải đấu");
    
    const standings = calculateStandings(tour.fixtures, tour.teams);
    const stats = calculateTournamentStats(tour.fixtures, tour.teams);

    res.render("tournament", { 
        tour: tour, 
        standings: standings,
        stats: stats 
    });
});

// API: BXH & Thống kê dạng JSON để client refresh không cần F5
router.get("/tournament/:id/standings.json", (req, res) => {
    const id = req.params.id;
    const tournaments = getTournaments();
    const tour = tournaments.find(t => t.id == id);
    if (!tour) return res.status(404).json({ status: "error" });
    const standings = calculateStandings(tour.fixtures, tour.teams);
    res.json({ status: "success", standings });
});

router.get("/tournament/:id/stats.json", (req, res) => {
    const id = req.params.id;
    const tournaments = getTournaments();
    const tour = tournaments.find(t => t.id == id);
    if (!tour) return res.status(404).json({ status: "error" });
    const stats = calculateTournamentStats(tour.fixtures, tour.teams);
    res.json({ status: "success", stats });
});

// CÁC ROUTE CẦN BẢO VỆ (checkAuth)

router.get("/create", checkAuth, (req, res) => { res.render("create"); });

router.post("/create", checkAuth, upload.single('tournamentImage'), (req, res) => {
    const { name, organizer, mode, teams, fieldType } = req.body;
    const numTeams = parseInt(teams);
    const imageFilename = req.file ? req.file.filename : 'default.png';
    const tournaments = getTournaments();
    const newId = tournaments.length > 0 ? tournaments[tournaments.length - 1].id + 1 : 1;
    
    let autoBracket = null, autoFixtures = null;
    if (mode === "Loại trực tiếp") {
        autoBracket = generateBracketData(numTeams);
    } else if (mode === "Chia bảng đấu") {
        autoFixtures = generateFixtures(numTeams);
        const teamsQualify = Math.ceil(numTeams / 2);
        autoBracket = generateBracketData(teamsQualify);
    } 

    let teamList = [];
    for(let i = 1; i <= numTeams; i++) teamList.push({ id: `t${i}`, name: `Đội ${i}`, logo: 'default.png' });

    const newTournament = {
        id: newId, name: name, organizer: organizer, mode: mode,
        fieldType: fieldType || "Sân 7",
        teams: teamList, teamsCount: numTeams, image: imageFilename,
        bracketData: autoBracket, fixtures: autoFixtures
    };
    tournaments.push(newTournament);
    saveTournaments(tournaments);
    res.redirect("/");
});

router.post("/delete/:id", checkAuth, (req, res) => {
    const id = parseInt(req.params.id);
    const tournaments = getTournaments();
    const newTournaments = tournaments.filter(t => t.id !== id);
    saveTournaments(newTournaments);
    res.redirect("/");
});

router.post("/tournament/:id/save-bracket", checkAuth, (req, res) => {
    const id = req.params.id;
    const tournaments = getTournaments();
    const tourIndex = tournaments.findIndex(t => t.id == id);
    if (tourIndex !== -1) {
        tournaments[tourIndex].bracketData = req.body.bracketData;
        saveTournaments(tournaments);
        res.json({ status: "success" });
    } else { res.status(404).json({ status: "error" }); }
});

router.post("/tournament/:id/update-match-score", checkAuth, (req, res) => {
    const tourId = req.params.id;
    const { matchId, score1, score2, lineup1, lineup2, events } = req.body;
    const tournaments = getTournaments();
    const tourIndex = tournaments.findIndex(t => t.id == tourId);
    if (tourIndex !== -1) {
        const tour = tournaments[tourIndex];
        let matchFound = false;
        if (tour.fixtures) {
            tour.fixtures.forEach(group => {
                const match = group.matches.find(m => m.id === matchId);
                if (match) {
                    match.score1 = score1 !== "" ? parseInt(score1) : null;
                    match.score2 = score2 !== "" ? parseInt(score2) : null;
                    match.lineup1 = lineup1; match.lineup2 = lineup2; 
                    match.events = events;
                    matchFound = true;
                }
            });
        }
        if (matchFound) {
            saveTournaments(tournaments);
            res.json({ status: "success" });
        } else { res.status(404).json({ status: "error" }); }
    } else { res.status(404).json({ status: "error" }); }
});

router.post("/tournament/:id/edit-team", checkAuth, upload.single('teamLogo'), (req, res) => {
    const tourId = req.params.id;
    const { oldName, newName } = req.body;
    const newLogo = req.file ? req.file.filename : null;
    const tournaments = getTournaments();
    const tourIndex = tournaments.findIndex(t => t.id == tourId);
    if (tourIndex !== -1) {
        const tour = tournaments[tourIndex];
        const teamParams = tour.teams.find(t => t.name === oldName);
        if (teamParams) {
            teamParams.name = newName;
            if (newLogo) teamParams.logo = newLogo;
        }
        if (tour.fixtures) {
            tour.fixtures.forEach(group => {
                group.matches.forEach(match => {
                    if (match.team1 === oldName) match.team1 = newName;
                    if (match.team2 === oldName) match.team2 = newName;
                });
            });
        }
        if (tour.bracketData && tour.bracketData.teams) {
            tour.bracketData.teams.forEach(pair => {
                if (pair[0] === oldName) pair[0] = newName;
                if (pair[1] === oldName) pair[1] = newName;
            });
        }
        saveTournaments(tournaments);
        res.redirect("/tournament/" + tourId);
    } else { res.send("Lỗi: Không tìm thấy giải đấu"); }
});

router.post("/tournament/:id/end-group-stage", checkAuth, (req, res) => {
    const id = req.params.id;
    const tournaments = getTournaments();
    const tourIndex = tournaments.findIndex(t => t.id == id);
    if (tourIndex !== -1) {
        const tour = tournaments[tourIndex];
        const standings = calculateStandings(tour.fixtures, tour.teams);
        let newBracketTeams = [];
        for (let i = 0; i < standings.length; i += 2) {
            const group1 = standings[i], group2 = standings[i+1];
            if (group1 && group2) {
                const winner1 = group1.teams[0] ? group1.teams[0].name : "Chưa xác định";
                const runner2 = group2.teams[1] ? group2.teams[1].name : "Chưa xác định";
                const winner2 = group2.teams[0] ? group2.teams[0].name : "Chưa xác định";
                const runner1 = group1.teams[1] ? group1.teams[1].name : "Chưa xác định";
                newBracketTeams.push([winner1, runner2]);
                newBracketTeams.push([winner2, runner1]);
            }
        }
        if (tour.bracketData) {
            tour.bracketData.teams = newBracketTeams;
            let matchCount = newBracketTeams.length, results = [];
            while (matchCount >= 1) {
                let roundMatches = [];
                for (let i = 0; i < matchCount; i++) roundMatches.push([null, null]);
                results.push(roundMatches);
                matchCount = matchCount / 2;
            }
            tour.bracketData.results = results;
        }
        saveTournaments(tournaments);
        res.json({ status: "success", message: "Đã tạo Bracket từ kết quả vòng bảng!", bracketData: tour.bracketData });
    } else { res.status(404).json({ status: "error" }); }
});

router.post("/api/upload-image", checkAuth, upload.single('image'), (req, res) => {
    if (req.file) { res.json({ status: 'success', filename: req.file.filename }); } 
    else { res.status(400).json({ status: 'error', message: 'No file' }); }
});
// --- MỚI: API LƯU DANH SÁCH CẦU THỦ (ROSTER) ---
router.post("/tournament/:id/save-roster", (req, res) => {
    const tourId = req.params.id;
    const { teamId, teamName, players } = req.body;

    const tournaments = getTournaments();
    const tourIndex = tournaments.findIndex(t => t.id == tourId);

    if (tourIndex !== -1) {
        const tour = tournaments[tourIndex];
        let team = null;
        if (teamId) team = (tour.teams || []).find(t => t.id === teamId);
        if (!team && teamName) {
            const norm = (s) => String(s || '').trim().toLowerCase();
            team = (tour.teams || []).find(t => norm(t.name) === norm(teamName));
        }
        if (team) {
            team.players = players;
            saveTournaments(tournaments);
            res.json({ status: "success", message: "Đã cập nhật danh sách cầu thủ!", teamId: team.id || null });
        } else {
            const nextIndex = (tour.teams && Array.isArray(tour.teams)) ? (tour.teams.length + 1) : 1;
            const newId = `t${nextIndex}`;
            const newTeam = { id: newId, name: teamName || `Đội ${nextIndex}`, logo: 'default.png', players: players };
            if (!tour.teams || !Array.isArray(tour.teams)) tour.teams = [];
            tour.teams.push(newTeam);
            tour.teamsCount = Array.isArray(tour.teams) ? tour.teams.length : tour.teamsCount;
            saveTournaments(tournaments);
            res.json({ status: "success", message: "Đã tạo đội và lưu danh sách!", teamId: newId });
        }
    } else {
        res.status(404).json({ status: "error" });
    }
});

module.exports = router;
