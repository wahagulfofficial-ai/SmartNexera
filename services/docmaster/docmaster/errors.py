class DocError(Exception):
    """A problem the user can understand. `code` is stable, `message` is plain English."""

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message
