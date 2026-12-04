const fs = require('fs');
const path = require('path');

// 1. Process public/css/style.css
function updateStyleCss() {
    let css = fs.readFileSync('public/css/style.css', 'utf8');

    // Add Saffron typography theme variables to :root
    if (!css.includes('--text-saffron-primary')) {
        css = css.replace(
            '--text-on-dark: #FFFFFF;',
            `/* Light Saffron Typography Theme (Strict Requirement: No pure white text anywhere) */\n  --text-saffron-primary: #F4C27A;\n  --text-saffron-light: #FDE68A;\n  --text-saffron-pale: #FCE6A4;\n  --text-saffron-gold: #F7B519;\n  --text-saffron-muted: #E5A955;\n  --text-on-dark: #F4C27A;`
        );
    }

    // Replace text color declarations
    // color: #FFFFFF !important; -> color: #F4C27A !important;
    css = css.replace(/color\s*:\s*#FFFFFF\s*!important\s*;/gi, 'color: #F4C27A !important;');
    css = css.replace(/color\s*:\s*#FFF\s*!important\s*;/gi, 'color: #F4C27A !important;');
    css = css.replace(/color\s*:\s*white\s*!important\s*;/gi, 'color: #F4C27A !important;');

    // color: #FFFFFF; -> color: #F4C27A;
    css = css.replace(/color\s*:\s*#FFFFFF\s*;/gi, 'color: #F4C27A;');
    css = css.replace(/color\s*:\s*#FFF\s*;/gi, 'color: #F4C27A;');
    css = css.replace(/color\s*:\s*white\s*;/gi, 'color: #F4C27A;');

    // Specific button hover states:
    css = css.replace(
        '.btn-secondary:hover {\n  background: #0D3B70 !important;\n  color: #F4C27A !important;',
        '.btn-secondary:hover {\n  background: #0D3B70 !important;\n  color: #FDE68A !important;'
    );
    css = css.replace(
        '.btn-navy-dark:hover {\n  background: #0D3B70 !important;\n  color: #F4C27A !important;',
        '.btn-navy-dark:hover {\n  background: #0D3B70 !important;\n  color: #FDE68A !important;'
    );

    fs.writeFileSync('public/css/style.css', css, 'utf8');
    console.log('Updated public/css/style.css');
}

// 2. Process HTML files
const htmlFiles = [
    'public/admin.html',
    'public/counselling.html',
    'public/dashboard.html',
    'public/hackathons.html',
    'public/home.html',
    'public/index.html',
    'public/predictor.html',
    'public/senior-connect.html'
];

function updateHtmlFiles() {
    for (const f of htmlFiles) {
        if (!fs.existsSync(f)) continue;
        let content = fs.readFileSync(f, 'utf8');

        // Replace color: #FFFFFF and color: #FFF and color: white in inline styles and scripts
        // Important: preserve background: #FFFFFF or background: white!
        content = content.replace(/color\s*:\s*#FFFFFF\s*!important/gi, 'color: #F4C27A !important');
        content = content.replace(/color\s*:\s*#FFF\s*!important/gi, 'color: #F4C27A !important');
        content = content.replace(/color\s*:\s*white\s*!important/gi, 'color: #F4C27A !important');

        content = content.replace(/color\s*:\s*#FFFFFF/gi, 'color: #F4C27A');
        content = content.replace(/color\s*:\s*#FFF\b/gi, 'color: #F4C27A');
        content = content.replace(/color\s*:\s*white\b/gi, 'color: #F4C27A');

        fs.writeFileSync(f, content, 'utf8');
        console.log(`Updated ${f}`);
    }
}

updateStyleCss();
updateHtmlFiles();
