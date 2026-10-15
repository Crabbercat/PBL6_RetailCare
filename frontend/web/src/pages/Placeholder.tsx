export default function Placeholder({ title }: { title: string }) {
    return (
        <div className="container page">
        <h1 className="page__title">{title}</h1>
        <p className="page__lead">This page is not built yet.</p>
        </div>
    );
}
