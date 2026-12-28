export default function Placeholder({ title }: { title: string }) {
    return (
        <div className="container page">
        <h1 className="page__title">{title}</h1>
        <p className="page__lead">The link may have changed or the page may no longer exist. <a href="/">Return home</a></p>
        </div>
    );
}
