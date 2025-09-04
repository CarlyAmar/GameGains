import logging


def get_logger(name: str) -> logging.Logger:
    """
    Get a logger with the specified name.
    
    :param name: The name of the logger.
    :return: A logger instance.
    """

    return logging.getLogger(name)


if __name__ == "__main__":
    # Configure logging
    logging.basicConfig(level=logging.DEBUG, format='%(asctime)s - %(levelname)s - %(message)s')

    # Example usage of logger
    logger = logging.getLogger(__name__)
    logger.info("This is an info message")
    logger.debug("This is a debug message")
    logger.error("This is an error message")
    logger.warning("This is a warning message")
    logger.critical("This is a critical message")
