const express = require("express");
const app = express();
const path = require("path");
// 1. Import session
const session = require('express-session');

app.set("views", path.join(__dirname, "apps", "views"));
app.set("view engine", "ejs");

app.use(express.static(path.join(__dirname, "public")));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// 2. Cấu hình Session (Thêm đoạn này)
app.use(session({
    secret: 'sport-manager-secret-key', // Chuỗi bí mật để mã hóa
    resave: false,
    saveUninitialized: true,
    cookie: { secure: false } // Để false khi chạy localhost
}));

// 3. Middleware chia sẻ biến 'user' cho toàn bộ View (Để check đăng nhập ở mọi nơi)
app.use((req, res, next) => {
    res.locals.user = req.session.user; // Nếu đã login, biến user sẽ có dữ liệu
    next();
});

const indexController = require("./apps/controllers/index");
app.use("/", indexController);

const PORT = 3000;
app.listen(PORT, () => {
  console.log(`Server đang chạy tại: http://localhost:${PORT}`);
});